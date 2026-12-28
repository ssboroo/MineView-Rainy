# MineView Cloud — Product One-Pager / Бүтээгдэхүүний товч танилцуулга

## Problem / Асуудал

Mining teams keep block models, drillholes, pit designs, and LiDAR in desktop
packages. Sharing a current 3D view with executives, contractors, or partners
usually means exporting files, installing software, or sending screenshots.

Уул уурхайн багууд блок модель, өрөмдлөг, карьерын зураг төсөл, LiDAR-аа
ширээний программд хадгалдаг. Удирдлага, гүйцэтгэгч, түнштэйгээ 3D үзэмж
хуваалцахын тулд файл экспортлох, программ суулгах, эсвэл зураг илгээх шаардлагатай
болдог.

## Solution / Шийдэл

MineView Cloud opens and shares 3D mining data in the browser. Engineers import
Leapfrog, Micromine, Deswik, Maptek Vulcan, Datamine, and GEOVIA deliverables,
inspect block models and cutoff grades, and send a `/share/<id>` link.

MineView Cloud нь уул уурхайн 3D өгөгдлийг браузераар нээж, хуваалцана.
Инженерүүд Leapfrog, Micromine, Deswik, Maptek Vulcan, Datamine, GEOVIA
өгөгдлийг импортлож, блок модель болон хязгаарын агуулгыг шалгаад
`/share/<id>` холбоос илгээнэ.

## ROI / Өгөөж

- No desktop install for reviewers.
- One browser studio for pit, underground, drilling, and resource review.
- Faster cutoff and grade-tonnage decisions with DuckDB reports.
- Share links expire and can require a passcode.

- Хянагчдад ширээний программ суулгах шаардлагагүй.
- Ил уурхай, далд уурхай, өрөмдлөг, нөөцийг нэг браузер студид харна.
- DuckDB тайлангаар хязгаарын агуулга, тонн шийдвэрийг хурдан гаргана.
- Хуваалцах холбоос хугацаатай, нууц үгтэй байж болно.

## Supported software and formats / Дэмжих программ ба формат

Leapfrog, Micromine, Deswik, Maptek Vulcan, Datamine, GEOVIA.  
`.omf`, `.dxf`, `.str`, `.dtm`, `.las/.laz`, `.glb`, `.obj`, `.ply`, `.csv`.

## Architecture / Архитектур

- Browser studio: Three.js, CesiumJS, point clouds, VTK.js
- API: FastAPI, DuckDB, Apache Arrow
- Storage: local disk or AWS S3 / CloudFront
- Database: PostGIS with SQLite fallback
- Deploy: Docker, including on-premise

Start a live demo at `/app`, or request an enterprise demo from `/`.
