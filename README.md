# CaterPro (Server)

Express + MongoDB API for CaterPro, a catering service management platform.

**Live URL:** _add after deployment_ · **Client repo:** _add link_

## Features
- Verifies BetterAuth JWTs through the client's JWKS; role and status read from the database
- Server-side booking totals, strict status workflow, soft delete
- Aggregation pipelines for dashboard analytics
- SSLCommerz with server-side validation and one successful payment per booking
- Gemini assistant limited to real package data

## Packages
express, mongodb, jose, zod, cors

## Run
`npm install`, copy `.env.example` to `.env`, then `npm run dev`.

## Deploy (Vercel)
Add the variables from `.env.example`. `SERVER_URL` is this deployment's URL; `CLIENT_URL` must match the client's `BETTER_AUTH_URL`.

## Note
Refunds are issued in the SSLCommerz merchant panel; the admin then records them in CaterPro.
