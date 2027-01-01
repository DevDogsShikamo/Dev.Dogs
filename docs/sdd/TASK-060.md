# TASK-060 — A public page for each business, its products with a photo, and a directory

Owner request, 2027-01-01: a shop or a vet adds its products and each client sees the catalogue; each business has a presentation page "exactly like the design I made for login-hero" (`public/login-hero.jpg`), the first and only theme
for now; the pages show what the business has (services, reviews, products) and a client explores the different businesses. Only in the test environment.

## 1. Who does what (the database decides)
| | Writes | Sees |
|---|---|---|
| Description and photo of a service or product | the owner, also the independent walker | everybody in the business; anybody, while the page is published |
| Page of the business (`negocio_paginas`) | the owner | its team and clients, and anybody, once published; before, only the owner |
| Directory and pages | nobody | anybody, without a session |

A visitor calls three functions and no table: `negocios_publicos` (the list), `negocio_publico` (one page) and `foto_publica` (asked by the photo Worker before it serves `/publico/n/…` or `/publico/s/…`).

## 2. Rules
| | |
|---|---|
| N-1 | **Servicios** has two lists, Servicios and Productos, each with its "Agregar". A product asks for name, type (food or accessory), price and description; a service also for its length and how it is charged. The record adds, changes or takes away the photo |
| N-2 | The client sees the photo and the description in Tienda and in Reservar. An app from before this change keeps saving services: without a description the one there stays |
| N-3 | **Perfil → Página de tu negocio**: headline, phrase, presentation, city, address of the shop, WhatsApp and Instagram, all optional. Nothing is public until "Publicar mi página"; "Dejar de publicar" takes it down at once. The screen says what becomes public |
| N-4 | Publishing needs the legal data of the business (Ley 1480 art. 50) and an account that is enabled. An account that is frozen or being deleted stops showing its page |
| N-5 | The page is `/negocio/<slug>`. The slug comes from the name the first time it is published and never changes: a link already shared keeps working |
| N-6 | The page shows: logo, name, headline, city, areas, services and products with price, photo and description, the public reviews (the rule of the landing: from three on), the business's own policies, its address and contact if it wrote them, and its legal name. Never: the document of a person (only the NIT of a company: the one of a person is the number of their ID card), the address and phone of the legal data, a client, a walker or the office |
| N-7 | **Theme "Margarita"** is the design of the owner: the grey-white bar, the lilac panel, the headline in two lines, the dog over it and the daisy, the city and the areas on the left, the handle and three words on the right. Without a headline of its own it says what the business offers ("Spa y tienda para tu perro.") |
| N-8 | `/negocios` lists the published pages by name, eight at a time, with a search and a filter by what they offer. The order is the alphabet and the page says so: nobody pays to be first |
| N-9 | Access is still by invitation: from the page one writes to the business or enters with its code. A client of that business goes to the portal from "Reservar" |
| N-10 | The terms say that there is a directory and what is public in it. New version of the texts: `2027-01-01b-borrador`; the lawyer still has to read it |

## 3. The theme
`src/pages/negocio/negocio.muten` draws it and `.mg` in `src/styles.css` dresses it; the colours are in `theme.muten`. The panel is measured in units of the original picture (1366 × 760), so it keeps its proportions on any computer; on a phone the same
pieces go one under the other. The dog and the daisy are traced from the owner's picture (`public/temas/`): if the original drawing turns up, it takes their place. The letters are Afacad Flux and Poppins (SIL OFL), the closest free ones.

## 4. Attack tests
- `tests/security/paginas.test.mjs` (PN-1 to PN-10): every role writes the page, the photo and the description of its business and of another; what a visitor gets is compared field by field; unpublished, frozen and deleted accounts; the slug; the
  limits of each text; a search with SQL in it.
- `worker/test/worker.test.mjs`: `/s/…` and `/publico/…`, keys, cache, and that the drain deletes no other key.
- `tests/client/paginas.test.mjs`, `tests/ui/paginas.test.mjs` and `tests/e2e/paginas.test.mjs`: N-1 to N-9 on the phone and on the computer.

## 5. Known limits
- The page is drawn in the browser: a search engine or the preview of a chat sees the general title of DevDogs, not the business.
- Nobody reviews a page before it is published; the business answers for it, and whoever sees something wrong writes to DevDogs.
- No stock, delivery or payment: a purchase goes to the client's account, as before.
- Nothing of this is in production. There: both migrations, the Worker before the app, and the site right after the version of the texts.
