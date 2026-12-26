# CaterPro (Server)

REST API for CaterPro, a catering service management platform where customers book catering packages, managers run events and an administrator manages the platform.

## Links

| | |
|---|---|
| Live API | https://caterpro-server-ruddy.vercel.app/ |
| Live website | https://caterpro-client-xi.vercel.app/ |
| Server repository | https://github.com/Ummeaymanwebdev/caterpro-server |
| Client repository | https://github.com/Ummeaymanwebdev/caterpro-client |

## Key features

- JWT verification using BetterAuth keys, with role and account status read from the database
- Role based authorization for Customer, Catering Manager and Admin
- Package CRUD with search, filtering, sorting and pagination
- Booking totals calculated on the server and a strict event status workflow
- SSLCommerz payment with server side validation and protection against duplicate payments
- Dashboard analytics with MongoDB aggregation pipelines
- In-app notifications, reviews and partner applications
- AI catering assistant (Gemini) limited to real package data

## NPM packages

| Package | Use |
|---|---|
| express | API server |
| mongodb | Database driver |
| jose | JWT verification |
| zod | Input validation |
| cors | Cross origin access for the client |

## Run locally

1. `npm install`
2. Copy `.env.example` to `.env` and fill in the values.
3. `npm run dev` (runs on http://localhost:5000)

## Environment variables

`PORT`, `MONGODB_URI`, `DB_NAME`, `CLIENT_URL`, `SERVER_URL`, `SSL_STORE_ID`, `SSL_STORE_PASSWORD`, `SSL_IS_LIVE`, `GEMINI_API_KEY`, `GEMINI_MODEL`
