# Deployment

---

## Prerequisites

- **MongoDB Atlas** account with a cluster created
- **Node.js** 22+ (for local builds)
- **Vercel** account (for client SPA hosting)
- **Render** account (for server hosting)
- **Cloudinary** account (for media storage, optional)
- **GitHub** repository (for CI/CD)

---

## Environment Variables

See [ENVIRONMENT.md](./ENVIRONMENT.md) for the complete reference.

For production, you must configure:

| Variable | Required | Source |
|---|---|---|
| `MONGO_URI` | Yes | MongoDB Atlas connection string |
| `JWT_ACCESS_SECRET` | Yes | Generate with `openssl rand -hex 64` |
| `COOKIE_SECRET` | Yes | Generate with `openssl rand -hex 32` |
| `IDENTITY_ENCRYPTION_KEY` | Yes | Generate with `openssl rand -hex 32` |
| `CORS_ORIGIN` | Yes | Your Vercel deployment URL |
| `CLOUDINARY_CLOUD_NAME` | No | Cloudinary dashboard |
| `CLOUDINARY_API_KEY` | No | Cloudinary dashboard |
| `CLOUDINARY_API_SECRET` | No | Cloudinary dashboard |

---

## Server Deployment (Render)

Use the checked-in `render.yaml` for an on-demand Free **Web Service**. Confirm the dashboard shows a Free plan before applying any Blueprint. If using manual setup, use Node 22, root directory `server`, build `npm ci --include=dev && npm run build`, start `npm start`, readiness probe `/api/v1/ready` and deploy only after CI checks pass. Copy the actual Render public URL from the service dashboard; service names can receive an unpredictable URL suffix.

Create a dedicated database and a least-privilege MongoDB Atlas database user for NEXPULSE; don't reuse another project's connection string, credentials or data. Require TLS and scope network access to the hosting service's published egress ranges. Use a dedicated Redis-compatible queue instance with TLS, authentication, and no-eviction policy. Do not use a shared queue or an untrusted endpoint.

Set `APP_URL` to the actual Render URL, `CLIENT_URL` and `CORS_ORIGIN` to the real Vercel origin, `MONGO_URI` and `REDIS_URL` to the private connection strings, plus random independent JWT and cookie secrets and a 64-hex-character identity encryption key. Never commit secret values. Inspect logs and `/api/v1/ready` for the database and provider readiness; Redis runtime reachability requires separate worker/log verification.

The free deployment is an on-demand pilot, not continuous monitoring or a production SLA. Optional AI, social OAuth, email, and billing are disabled explicitly until their real credentials are available. Follow the runtime configuration contract and update the Blueprint with the intended feature settings before enabling them. Keep queues enabled only with a real isolated Redis service. No sample privileged accounts or real customer data should be loaded.

## Client Deployment (Vercel)

Use the existing Git-connected Vite project with root `client`, output `dist`, and main production branch. The deployed client must call the actual Render API, not a guessed hostname. For reliable browser authentication, route `/api/*` through a same-origin Vercel external rewrite configured to the verified backend URL **before** the SPA fallback and use an empty production API base URL so requests are relative. Keep Secure and SameSite=Lax cookies. Verify the production rewrite, refresh after reload, logout, and protected-route denial in a real browser before claiming full hosted authentication works.

## CI/CD with GitHub Actions

Both `.github/workflows/ci.yml` and `.github/workflows/deploy.yml` retain lint, typecheck, build and test gates. CI also runs browser E2E and DevSecOps scans. Native Git integrations own deployments rather than duplicate third-party actions. Render's `autoDeployTrigger: checksPass` waits for CI on the linked branch; review and merge only passing PRs. Vercel tracks its configured production branch and deploys natively, so verify the exact main commit and hosted smoke tests. Do not assume Vercel waits for GitHub CI unless that project setting is independently confirmed. If manual deployment is necessary, use the provider dashboard after checks pass rather than storing a broad deployment token in GitHub.

---

## Docker Setup

### Server (multi-stage build)

Create `server/Dockerfile`:

```dockerfile
# ---- Build stage ----
FROM node:22-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .
RUN npm run build

# ---- Production stage ----
FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/package.json ./
RUN npm install --omit=dev

EXPOSE 10000
CMD ["node", "dist/index.js"]
```

### Client (nginx)

Create `client/Dockerfile`:

```dockerfile
FROM node:22-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .
RUN npm run build

FROM nginx:alpine
COPY --from=builder /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
```

Create `client/nginx.conf`:

```nginx
server {
  listen 80;
  server_name _;
  root /usr/share/nginx/html;
  index index.html;

  location / {
    try_files $uri $uri/ /index.html;
  }

  location /api/ {
    proxy_pass http://backend:10000;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection 'upgrade';
    proxy_set_header Host $host;
    proxy_cache_bypass $http_upgrade;
  }
}
```

### Docker Compose

Create `docker-compose.yml`:

```yaml
version: '3.8'

services:
  mongodb:
    image: mongo:7
    command: ["mongod", "--replSet", "rs0", "--bind_ip_all"]
    ports:
      - '27017:27017'
    volumes:
      - mongo-data:/data/db
    healthcheck:
      test: mongosh --quiet --eval "try { rs.status().ok } catch (error) { rs.initiate({_id:'rs0',members:[{_id:0,host:'mongodb:27017'}]}).ok }"
      interval: 10s
      timeout: 5s
      retries: 10

  server:
    build:
      context: ./server
    ports:
      - '10000:10000'
    environment:
      NODE_ENV: production
      PORT: 10000
      MONGO_URI: mongodb://mongodb:27017/nexpulse?replicaSet=rs0
      JWT_ACCESS_SECRET: ${JWT_ACCESS_SECRET}
      COOKIE_SECRET: ${COOKIE_SECRET}
      IDENTITY_ENCRYPTION_KEY: ${IDENTITY_ENCRYPTION_KEY}
      CORS_ORIGIN: http://localhost:80
    depends_on:
      mongodb:
        condition: service_healthy

  client:
    build:
      context: ./client
    ports:
      - '80:80'
    depends_on:
      - server

volumes:
  mongo-data:
```

---

## Monitoring & Logging

### Server Logging

- **Format:** Structured JSON via Winston
- **Log Levels:** `error`, `warn`, `info`, `debug` (configurable via `LOG_LEVEL`)
- **HTTP Logging:** Morgan streams to Winston for request/response logging
- **Output:** stdout (captured by Render/Vercel logging)

### Health Checks

- **`/api/v1/health`** — Full health check (server + database status, uptime, memory)
- **`/api/v1/ready`** — Readiness probe for orchestrators (returns 503 if DB disconnected)

### Recommended Production Monitoring

- **Render Dashboard** — Built-in logs, metrics, and alerts
- **MongoDB Atlas** — Built-in monitoring for database performance
- **Sentry** — Error tracking (add to both client and server)
- **Better Stack / Logtail** — Centralized log aggregation
