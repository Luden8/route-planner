# The application as one image: the API in Go, serving the built interface.
# compose.prod.yaml runs it; for development see scripts/dev.sh.

FROM node:24-alpine AS web
WORKDIR /web
RUN npm install --global pnpm@10.34.9
COPY web/package.json web/pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY web/ ./
RUN pnpm build

FROM golang:1.27.4-alpine AS api
WORKDIR /src
COPY server/go.mod server/go.sum ./
RUN go mod download
COPY server/ ./
RUN CGO_ENABLED=0 go build -trimpath -ldflags='-s -w' -o /out/api ./cmd/api

FROM alpine:3.24
# Time zones: which day is "today" depends on them.
RUN apk add --no-cache tzdata && adduser -D -H -u 10001 app && mkdir /state && chown app /state
COPY --from=api /out/api /usr/local/bin/api
COPY --from=web /web/dist /web
USER app
ENV WEB_DIR=/web ADMIN_PASSWORD_FILE=/state/admin-password.txt
ENTRYPOINT ["api"]
