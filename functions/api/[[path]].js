const base = "mineview.rainy.studio";
const sites = new Set([base,...["app","admin","api","docs"].map(p=>p+"."+base)]);
export async function onRequest({request}) {
  const u = new URL(request.url);
  if (!sites.has(u.hostname) || u.protocol !== "https:") return new Response(null,{status:403});
  const headers = new Headers(request.headers);
  const origin = headers.get("origin");
  if (origin && origin !== u.origin) return new Response(null,{status:403});
  if (origin) headers.set("origin","https://app."+base);
  headers.delete("host");
  headers.delete("x-forwarded-host");
  u.hostname = "mv-origin.rainy.studio";
  const res = await fetch(u, {method:request.method, headers, body:request.body, redirect:"manual"});
  const output = new Response(res.body,res);
  output.headers.set("Cache-Control","no-store");
  output.headers.delete("Access-Control-Allow-Origin");
  return output;
}
