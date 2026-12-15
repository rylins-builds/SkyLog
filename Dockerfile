# ── Frontend build ──
FROM alpine:latest AS frontend-build

RUN apk add --no-cache nodejs npm

WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ .
RUN npm run build

# ── Backend build ──
FROM alpine:latest AS backend-build

RUN apk add --no-cache go gcc musl-dev

WORKDIR /app
COPY backend-go/go.mod backend-go/go.sum ./
RUN go mod download
COPY backend-go/ .
# Bake the frontend into the binary so the image (like the standalone
# executables) is self-contained.
COPY --from=frontend-build /app/frontend/dist webdist/
# Release tag baked into the binary so /api/version (shown on the login and
# settings pages) matches the published image. Defaults to "dev" for local
# builds; CI passes the actual tag.
ARG VERSION=dev
RUN CGO_ENABLED=0 go build -ldflags "-X main.version=${VERSION}" -o skylog .

# ── Runtime ──
FROM alpine:latest

WORKDIR /app
RUN mkdir -p /app/data /app/static

COPY --from=backend-build /app/skylog .
COPY --from=frontend-build /app/frontend/dist /app/static

EXPOSE 3000

ENV PORT=3000
# Tells the binary it is running in the container: data lives in the mounted
# /app/data volume and the browser must not be auto-opened.
ENV SKYLOG_DOCKER=true

CMD ["./skylog"]
