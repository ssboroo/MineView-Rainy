from __future__ import annotations

import json
import os
import re
import threading
from typing import Any

import httpx
import sqlparse
from sqlparse.sql import Identifier, IdentifierList
from sqlparse.tokens import DML, Keyword

from .analytics import get_analytics

FORBIDDEN = re.compile(
    r"\b(DROP|DELETE|UPDATE|INSERT|ALTER|COPY|ATTACH|PRAGMA|CREATE|REPLACE|TRUNCATE|GRANT|REVOKE|EXECUTE|CALL|LOAD|INSTALL|EXPORT|IMPORT|VACUUM|DETACH)\b",
    re.I,
)
ALLOWED_TABLES = {
    "blocks_openpit",
    "points_openpit",
    "drill_openpit",
    "collars_openpit",
    "assays_openpit",
    "surveys_openpit",
}

ANSWERS = {
    "mn": {
        "blocked": "Аюулгүй байдлын үүднээс зөвхөн SELECT/WITH унших асуулгыг зөвшөөрнө.",
        "empty": "Асуулт хоосон байна.",
    },
    "en": {
        "blocked": "Only read-only SELECT/WITH queries are allowed.",
        "empty": "Question is required.",
    },
    "ru": {
        "blocked": "Разрешены только запросы SELECT/WITH.",
        "empty": "Нужен вопрос.",
    },
    "zh": {
        "blocked": "仅允许只读 SELECT/WITH 查询。",
        "empty": "请输入问题。",
    },
    "es": {
        "blocked": "Solo se permiten consultas SELECT/WITH de lectura.",
        "empty": "Se requiere una pregunta.",
    },
    "fr": {
        "blocked": "Seules les requêtes SELECT/WITH en lecture sont autorisées.",
        "empty": "Une question est requise.",
    },
}

_sessions: dict[str, list[dict[str, Any]]] = {}
_lock = threading.Lock()


def _lang(lang: str) -> str:
    return lang if lang in ANSWERS else "en"


def validate_sql(sql: str, allowed_tables: set[str] | None = None) -> str:
    text = (sql or "").strip().rstrip(";")
    if not text:
        raise ValueError("SQL is empty")
    if FORBIDDEN.search(text):
        raise ValueError("Forbidden SQL keyword")
    parsed = sqlparse.parse(text)
    if len(parsed) != 1:
        raise ValueError("Only a single statement is allowed")
    statement = parsed[0]
    first = statement.token_first(skip_cm=True)
    if first is None or first.ttype not in (DML, Keyword) or first.value.upper() not in {"SELECT", "WITH"}:
        raise ValueError("Only SELECT/WITH queries are allowed")
    tables = allowed_tables or ALLOWED_TABLES
    found = set()
    from_seen = False
    for token in statement.flatten():
        if token.ttype is Keyword and token.value.upper() in {"FROM", "JOIN"}:
            from_seen = True
            continue
        if from_seen and token.ttype is None:
            name = token.value.strip('"').split(".")[-1]
            if re.match(r"^[A-Za-z_][A-Za-z0-9_]*$", name):
                found.add(name.lower())
            from_seen = False
    for token in statement.tokens:
        if isinstance(token, Identifier):
            found.add(token.get_real_name().lower())
        if isinstance(token, IdentifierList):
            for ident in token.get_identifiers():
                found.add(ident.get_real_name().lower())
    unknown = {name for name in found if name in ALLOWED_TABLES or name.endswith("_openpit")} - tables
    extra = {name for name in found if name.endswith("_openpit") and name not in tables}
    if extra or unknown:
        raise ValueError("Query references a table that is not allowed")
    if "limit" not in text.lower():
        text = f"{text} LIMIT 200"
    else:
        match = re.search(r"limit\s+(\d+)", text, re.I)
        if match and int(match.group(1)) > 500:
            text = re.sub(r"limit\s+\d+", "LIMIT 500", text, flags=re.I)
    return text


def execute_sql(sql: str) -> dict[str, Any]:
    safe = validate_sql(sql)
    engine = get_analytics()
    with engine.lock:
        frame = engine.con.execute(safe).df()
    rows = json.loads(frame.head(50).to_json(orient="records"))
    return {"sql": safe, "rowCount": int(len(frame)), "rows": rows, "columns": list(frame.columns)}


def _schema_prompt() -> str:
    engine = get_analytics()
    parts = []
    with engine.lock:
        for table in sorted(ALLOWED_TABLES):
            try:
                cols = engine.con.execute(f"DESCRIBE {table}").fetchall()
            except Exception:
                continue
            parts.append(table + "(" + ", ".join(f"{c[0]} {c[1]}" for c in cols) + ")")
    return "\n".join(parts)


def _llm_sql(question: str, lang: str) -> str | None:
    api_key = os.environ.get("LLM_API_KEY") or os.environ.get("OPENAI_API_KEY")
    if not api_key:
        return None
    base = (os.environ.get("LLM_BASE_URL") or "https://api.openai.com/v1").rstrip("/")
    model = os.environ.get("LLM_MODEL") or "gpt-4o-mini"
    payload = {
        "model": model,
        "temperature": 0,
        "response_format": {"type": "json_object"},
        "messages": [
            {
                "role": "system",
                "content": (
                    "You generate read-only DuckDB SQL for a mining dataset. "
                    "Return JSON {\"sql\": \"...\", \"intent\": \"...\"}. "
                    "Use SELECT/WITH only, always include LIMIT, never mutate data.\n"
                    f"Schema:\n{_schema_prompt()}"
                ),
            },
            {"role": "user", "content": question},
        ],
    }
    try:
        res = httpx.post(
            f"{base}/chat/completions",
            headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
            json=payload,
            timeout=20.0,
        )
        res.raise_for_status()
        content = res.json()["choices"][0]["message"]["content"]
        data = json.loads(content)
        return str(data.get("sql") or "")
    except Exception:
        return None


def _numbers(text: str) -> list[float]:
    return [float(x) for x in re.findall(r"\d+(?:\.\d+)?", text)]


def deterministic_query(question: str, lang: str) -> dict[str, Any]:
    q = question.lower()
    lang = _lang(lang)
    engine = get_analytics()
    nums = _numbers(q)
    field = "cu"
    if any(tok in q for tok in ["au", "алт", "gold", "золот", "金", "oro"]):
        field = "au"
    elif any(tok in q for tok in ["fe", "төмөр", "iron", "желез", "铁", "hierro", "fer"]):
        field = "fe"

    actions: list[dict] = []
    sql = ""
    citations: dict[str, Any] = {}

    multi = re.findall(r"(cu|au|fe)\s*([><]=?)\s*(\d+(?:\.\d+)?)", q)
    if len(multi) >= 2 or (" and " in q and "cu" in q and "au" in q):
        clauses = []
        for name, op, value in multi or [("cu", ">", str(nums[0] if nums else 0.8)), ("au", ">", str(nums[1] if len(nums) > 1 else 0.4))]:
            clauses.append(f"{name} {op} {float(value)}")
        sql = f"SELECT COUNT(*) AS n, SUM(dx*dy*dz*density) AS tonnage, AVG(cu) AS avg_cu, AVG(au) AS avg_au FROM blocks_openpit WHERE {' AND '.join(clauses)} LIMIT 200"
        result = execute_sql(sql)
        row = result["rows"][0] if result["rows"] else {}
        answer = {
            "mn": f"Олон нөхцөлт шүүлт: {row.get('n', 0)} блок, {float(row.get('tonnage') or 0):.0f} т.",
            "en": f"Multi-condition filter: {row.get('n', 0)} blocks, {float(row.get('tonnage') or 0):.0f} t.",
            "ru": f"Многоусловный фильтр: {row.get('n', 0)} блоков, {float(row.get('tonnage') or 0):.0f} т.",
            "zh": f"多条件筛选：{row.get('n', 0)} 块体，{float(row.get('tonnage') or 0):.0f} 吨。",
            "es": f"Filtro múltiple: {row.get('n', 0)} bloques, {float(row.get('tonnage') or 0):.0f} t.",
            "fr": f"Filtre multi-conditions : {row.get('n', 0)} blocs, {float(row.get('tonnage') or 0):.0f} t.",
        }[lang]
        actions.append({"type": "set_cutoff", "field": "cu", "cutoff": float(multi[0][2]) if multi else 0.8})
        return _pack(answer, result, actions, lang, engine="duckdb")

    if any(tok in q for tok in ["bench", "догол", "уступ", "台阶", "banco", "gradin"]):
        sql = "SELECT bench, COUNT(*) AS n, SUM(dx*dy*dz*density) AS tonnage, AVG(cu) AS avg_cu FROM blocks_openpit GROUP BY bench ORDER BY bench LIMIT 200"
        result = execute_sql(sql)
        best = max(result["rows"], key=lambda r: float(r.get("avg_cu") or 0), default={})
        answer = {
            "mn": f"Догол бүрийн харьцуулалт: хамгийн өндөр дундаж Cu {best.get('bench')} дээр {float(best.get('avg_cu') or 0):.3f}%.",
            "en": f"Bench comparison: highest average Cu is {float(best.get('avg_cu') or 0):.3f}% on bench {best.get('bench')}.",
            "ru": f"Сравнение уступов: максимум Cu {float(best.get('avg_cu') or 0):.3f}% на {best.get('bench')}.",
            "zh": f"台阶对比：最高平均铜品位 {float(best.get('avg_cu') or 0):.3f}% ，台阶 {best.get('bench')}。",
            "es": f"Comparación de bancos: Cu medio máximo {float(best.get('avg_cu') or 0):.3f}% en {best.get('bench')}.",
            "fr": f"Comparaison des gradins : Cu moyen max {float(best.get('avg_cu') or 0):.3f}% sur {best.get('bench')}.",
        }[lang]
        if best.get("bench") is not None:
            actions.append({"type": "focus_bench", "bench": best.get("bench")})
        return _pack(answer, result, actions, lang)

    if any(tok in q for tok in ["litholog", "литолог", "岩性", "litolog"]):
        sql = "SELECT lithology, COUNT(*) AS n, SUM(dx*dy*dz*density) AS tonnage, AVG(cu) AS avg_cu FROM blocks_openpit GROUP BY lithology LIMIT 200"
        result = execute_sql(sql)
        answer = {
            "mn": "Литологийн задаргаа DuckDB-ээс гаргалаа.",
            "en": "Lithology breakdown from DuckDB.",
            "ru": "Разбивка по литологии из DuckDB.",
            "zh": "已从 DuckDB 生成岩性分解。",
            "es": "Desglose de litología desde DuckDB.",
            "fr": "Répartition lithologique depuis DuckDB.",
        }[lang]
        return _pack(answer, result, actions, lang)

    if any(tok in q for tok in ["intercept", "өрөм", "drill", "цооног", "скважин", "钻孔", "sondaje", "sondage"]):
        sql = "SELECT hole_id, AVG(cu) AS avg_cu, MAX(cu) AS max_cu, MAX(depth) AS depth FROM drill_openpit GROUP BY hole_id ORDER BY max_cu DESC LIMIT 20"
        result = execute_sql(sql)
        best = result["rows"][0] if result["rows"] else {}
        hole = best.get("hole_id", "")
        answer = {
            "mn": f"{hole} цооног хамгийн өндөр агуулгатай (max Cu {float(best.get('max_cu') or 0):.3f}%).",
            "en": f"{hole} is the highest-grade hole (max Cu {float(best.get('max_cu') or 0):.3f}%).",
            "ru": f"{hole} — скважина с максимальным Cu {float(best.get('max_cu') or 0):.3f}%.",
            "zh": f"{hole} 为最高品位钻孔（最高 Cu {float(best.get('max_cu') or 0):.3f}%）。",
            "es": f"{hole} es el sondaje de mayor ley (Cu máx {float(best.get('max_cu') or 0):.3f}%).",
            "fr": f"{hole} est le sondage le plus riche (Cu max {float(best.get('max_cu') or 0):.3f}%).",
        }[lang]
        if hole:
            actions.append({"type": "highlight_drillhole", "holeId": hole})
            actions.append({"type": "fly_to", "holeId": hole})
        return _pack(answer, result, actions, lang)

    if any(tok in q for tok in ["strip", "хуулалт", "вскрыш", "剥采", "desmonte", "découverture"]):
        sql = "SELECT SUM(CASE WHEN lithology='ORE' THEN dx*dy*dz*density ELSE 0 END) AS ore, SUM(CASE WHEN lithology!='ORE' THEN dx*dy*dz*density ELSE 0 END) AS waste FROM blocks_openpit LIMIT 200"
        result = execute_sql(sql)
        row = result["rows"][0] if result["rows"] else {}
        ore = float(row.get("ore") or 0)
        waste = float(row.get("waste") or 0)
        ratio = waste / ore if ore else 0
        answer = {
            "mn": f"Хуулалтын харьцаа {ratio:.2f} (хаягдал {waste:.0f} т / хүдэр {ore:.0f} т).",
            "en": f"Stripping ratio {ratio:.2f} (waste {waste:.0f} t / ore {ore:.0f} t).",
            "ru": f"Коэффициент вскрыши {ratio:.2f}.",
            "zh": f"剥采比 {ratio:.2f}。",
            "es": f"Ratio de desmonte {ratio:.2f}.",
            "fr": f"Ratio de découverture {ratio:.2f}.",
        }[lang]
        return _pack(answer, result, actions, lang)

    if any(tok in q for tok in ["cutoff", "мэдрэмж", "sensitiv", "борт", "边界", "corte", "coupure", "nsr"]):
        cuts = nums[:3] or [0.2, 0.3, 0.5]
        rows = []
        for cut in cuts:
            qres = engine.query("openpit-blocks", {"cutoff": cut, "gradeField": field, "cuMin": cut if field == "cu" else None})
            rows.append({"cutoff": cut, "tonnage": qres["tonnage"], "averageGrade": qres["averageGrade"]})
        sql = f"SELECT {field}, dx, dy, dz, density FROM blocks_openpit WHERE {field} >= {cuts[0]} LIMIT 200"
        result = {"sql": sql, "rowCount": len(rows), "rows": rows, "columns": ["cutoff", "tonnage", "averageGrade"]}
        answer = {
            "mn": f"Хязгаарын мэдрэмж: {cuts[0]} → {rows[0]['tonnage']:.0f} т.",
            "en": f"Cutoff sensitivity: {cuts[0]} → {rows[0]['tonnage']:.0f} t.",
            "ru": f"Чувствительность борта: {cuts[0]} → {rows[0]['tonnage']:.0f} т.",
            "zh": f"边界品位敏感性：{cuts[0]} → {rows[0]['tonnage']:.0f} 吨。",
            "es": f"Sensibilidad de corte: {cuts[0]} → {rows[0]['tonnage']:.0f} t.",
            "fr": f"Sensibilité de coupure : {cuts[0]} → {rows[0]['tonnage']:.0f} t.",
        }[lang]
        actions.append({"type": "set_cutoff", "field": field, "cutoff": cuts[0]})
        return _pack(answer, result, actions, lang)

    if any(tok in q for tok in ["jorc", "measured", "indicated", "inferred", "нөөц", "запас", "资源", "recurso", "ressource", "classif"]):
        from .geology import classify_resources

        blocks = engine.blocks_frame()
        holes = engine.collars_frame()
        classified = classify_resources(blocks, holes, grade_field=field)
        sql = "SELECT lithology, COUNT(*) AS n FROM blocks_openpit GROUP BY lithology LIMIT 200"
        result = {"sql": sql, "rowCount": len(classified["classes"]), "rows": classified["classes"], "columns": ["class", "tonnage", "averageGrade"]}
        measured = next((c for c in classified["classes"] if c["class"] == "Measured"), {})
        answer = {
            "mn": f"JORC: Measured {measured.get('tonnage', 0):.0f} т, дундаж {measured.get('averageGrade', 0):.3f}.",
            "en": f"JORC: Measured {measured.get('tonnage', 0):.0f} t at {measured.get('averageGrade', 0):.3f}.",
            "ru": f"JORC: Measured {measured.get('tonnage', 0):.0f} т.",
            "zh": f"JORC：探明 {measured.get('tonnage', 0):.0f} 吨。",
            "es": f"JORC: medido {measured.get('tonnage', 0):.0f} t.",
            "fr": f"JORC : mesuré {measured.get('tonnage', 0):.0f} t.",
        }[lang]
        actions.append({"type": "toggle_layer", "layerId": "blocks", "visible": True})
        return _pack(answer, result, actions, lang)

    cutoff = nums[0] if nums else 0.3
    if cutoff > 5 and field != "fe":
        cutoff = cutoff / 100.0
    sql = f"SELECT COUNT(*) AS n, SUM(dx*dy*dz*density) AS tonnage, AVG({field}) AS avg_grade FROM blocks_openpit WHERE {field} >= {cutoff} LIMIT 200"
    result = execute_sql(sql)
    row = result["rows"][0] if result["rows"] else {}
    answer = {
        "mn": f"{cutoff:g}-аас дээш {field.upper()} нөөц {float(row.get('tonnage') or 0):.0f} т, дундаж {float(row.get('avg_grade') or 0):.3f}.",
        "en": f"Above {cutoff:g} {field.upper()} cutoff: {float(row.get('tonnage') or 0):.0f} t at average {float(row.get('avg_grade') or 0):.3f}.",
        "ru": f"Выше борта {cutoff:g} {field.upper()}: {float(row.get('tonnage') or 0):.0f} т.",
        "zh": f"高于 {cutoff:g} {field.upper()}：{float(row.get('tonnage') or 0):.0f} 吨。",
        "es": f"Sobre {cutoff:g} {field.upper()}: {float(row.get('tonnage') or 0):.0f} t.",
        "fr": f"Au-dessus de {cutoff:g} {field.upper()} : {float(row.get('tonnage') or 0):.0f} t.",
    }[lang]
    actions.append({"type": "set_cutoff", "field": field, "cutoff": cutoff})
    citations = {"tonnage": row.get("tonnage"), "rowCount": result["rowCount"]}
    packed = _pack(answer, result, actions, lang)
    packed["citations"] = citations
    return packed


def _pack(answer: str, result: dict, actions: list[dict], lang: str, engine: str = "duckdb") -> dict[str, Any]:
    return {
        "answer": answer,
        "engine": engine,
        "sql": result.get("sql"),
        "rowCount": result.get("rowCount"),
        "table": result.get("rows"),
        "columns": result.get("columns"),
        "actions": actions,
        "action": actions[0] if actions else None,
        "data": {"rows": result.get("rows"), "rowCount": result.get("rowCount"), "tonnage": (result.get("rows") or [{}])[0].get("tonnage") if result.get("rows") else 0},
        "lang": lang,
        "citations": {"sql": result.get("sql"), "rowCount": result.get("rowCount")},
    }


def ask(question: str, lang: str = "mn", session_id: str | None = None, dataset_id: str = "openpit-blocks") -> dict[str, Any]:
    lang = _lang(lang)
    if not question.strip():
        raise ValueError(ANSWERS[lang]["empty"])
    session_id = session_id or "default"
    sql = _llm_sql(question, lang)
    result: dict[str, Any]
    if sql:
        try:
            executed = execute_sql(sql)
            preview = executed["rows"][:5]
            answer = {
                "mn": f"DuckDB {executed['rowCount']} мөр буцаалаа.",
                "en": f"DuckDB returned {executed['rowCount']} rows.",
                "ru": f"DuckDB вернул {executed['rowCount']} строк.",
                "zh": f"DuckDB 返回 {executed['rowCount']} 行。",
                "es": f"DuckDB devolvió {executed['rowCount']} filas.",
                "fr": f"DuckDB a renvoyé {executed['rowCount']} lignes.",
            }[lang]
            result = _pack(answer, executed, [], lang, engine="llm-duckdb")
            result["table"] = preview
        except Exception:
            result = deterministic_query(question, lang)
    else:
        result = deterministic_query(question, lang)
    result["sessionId"] = session_id
    result["datasetId"] = dataset_id
    with _lock:
        history = _sessions.setdefault(session_id, [])
        history.append({"role": "user", "content": question})
        history.append({"role": "assistant", "content": result["answer"], "sql": result.get("sql")})
        result["history"] = history[-20:]
    return result


def session_history(session_id: str) -> list[dict[str, Any]]:
    with _lock:
        return list(_sessions.get(session_id, []))
