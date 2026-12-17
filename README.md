# Хөвсгөл Хүлэмж — Зөвлөх үйлчилгээний PWA (туршилтын хувилбар)

Шууд үзэх: **https://khuvsgul-hulemj.netlify.app** (нөөц хаяг: https://nerguinandav-cpu.github.io/KHUVSGULKHULEMJ/)

`main` руу push хийх бүрт Netlify болон GitHub Pages автоматаар шинэчлэгдэнэ.

Хөвсгөл аймгийн хүлэмжийн зөвлөх үйлчилгээний вэб апп: хүлэмж эрхлэгч, зөвлөх, агрономич,
аймгийн хяналтын самбар, цахим сургалт, мэдлэгийн сангаас хариулдаг чатбот. Гадны CDN-гүй,
офлайн ажилладаг статик сайт.

## Нэвтрэх хаягууд (дүр бүр тусдаа)
- `/` — Хүлэмж эрхлэгч (утасны дугаараар)
- `/zovloh/` — Зөвлөх
- `/agronomich/` — Агрономич
- `/khyanalt/` — Аймгийн хяналт

## Сервер (Supabase)
- Өгөгдлийн сангийн бүтэц: `supabase/schema.sql` (SQL Editor-т ажиллуулна, дахин ажиллуулж болно).
- Authentication → Sign In / Providers → Email → **Confirm email** унтраалттай байна.
- Эрхлэгч утасны дугаар + ПИН кодоор өөрөө бүртгүүлнэ.
- Ажилтан: Authentication → Users → Add user (имэйл, нууц үг, Auto Confirm), дараа нь SQL Editor-т:
  `select public.set_staff('имэйл', 'advisor' | 'agronomist' | 'admin', 'Нэр');`
- Хөтөч дээр зөвхөн publishable түлхүүр (`js/cloud.js`). Secret түлхүүрийг хэзээ ч код руу бүү хий.

## Дэлгэцүүд
`#home` Нүүр • `#owner` Хүлэмж эрхлэгч • `#advisor` Зөвлөх • `#agronomist` Агрономич •
`#admin` Хяналт • `#learning` Цахим сургалт • `#chatbot` AI чатбот

## Локал дээр ажиллуулах
```
python3 -m http.server 8080
```
http://localhost:8080 нээнэ.

## CSS дахин build хийх (HTML/JS-д шинэ Tailwind класс нэмсэн бол)
```
npm install
npx tailwindcss -c tailwind.config.js -i src/input.css -o css/app.css --minify
```

## Шинэ хувилбар гаргахдаа
`sw.js` доторх `CACHE` нэрийг (`khh-v2` → `khh-v3`) нэмэгдүүлнэ, тэгэхгүй бол суулгасан утсууд хуучин хувилбараа харуулсаар байна.

## Тэмдэглэл
- Өгөгдөл хөтчийн localStorage-д хадгалагдана; жишээ өгөгдөл `js/data.js`-д.
- Чатботыг Claude AI-тай холбох бол тохиргоонд өөрийн серверийн хаягийг оруулна:
  POST `{question, history, context}` → `{answer}`. API түлхүүрийг зөвхөн сервер дээр хадгална.
