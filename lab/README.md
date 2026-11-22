# Lab: where the SSR engine sends its own requests

A second root cause, separate from the initializer crash in the repository root and separate
from [angular/angular-cli#34754](https://github.com/angular/angular-cli/issues/34754).

The question this lab asks is not "what does the engine do with an error". It is **who chooses the
address of the HTTP calls the server makes while rendering**. Every answer below is read from the
target's own nginx access log, not from the Angular server's message, so "the call went there" is
ground truth.

## Pieces

| | What |
| --- | --- |
| `docker-compose.yml` | two nginx containers, everything published on 127.0.0.1 only |
| `nginx/targets.conf` | the internal services: `4443` TLS (a plain request gets 400), `4500` 403 with a body, `4501` 500, `4502` 200, `4504` 404, `4505`-`4507` redirects, `4503` nothing listening |
| `nginx/edge.conf` | the front door, twice: `8080` forwards `Host $http_host`, `8081` forwards `Host $host` (the mitigation) |
| `fuzz.mjs` | raw-socket requests with full control of the request line and headers; per case it records what the visitor got, where the outbound call went, and whether the process survived |
| `nginx/victim.conf`, `nginx/attacker.conf` | two DNS names on one network, for the cross-name run |
| `suite-*.mjs` | the runs |
| `evidence/` | one JSON per run, with the server log of every case that exited |

## Builds

Three variants of the same application, all with the second use the `provideAppInitializer` API
reference names: runtime configuration loaded from a **relative** URL
(`src/app/app.config.relative.ts`), which `platform-server` rewrites against the origin the engine
derived from the request (`_server-chunk.mjs:257-282`).

```sh
ng run ng-crash:build-legacy:production,relative   # CommonEngine + zone.js   -> dist/legacy-relative
ng build -c production,relative                    # current template         -> dist/relative
ng build -c production,fastify-relative            # Fastify server file      -> dist/fastify-relative
```

## Run

The TLS listener needs a throwaway certificate, generated locally and not checked in:

```sh
openssl req -x509 -newkey rsa:2048 -nodes -keyout nginx/lab.key -out nginx/lab.crt -days 365 -subj "/CN=localhost"
```


```sh
docker compose up -d
node suite-port.mjs       # the port of an allowed name
node suite-xff.mjs        # proxy headers against the "Host $host" mitigation
node suite-redirect.mjs   # is the allow-list re-checked after a redirect
node suite-star.mjs       # allowedHosts ["*"]
node suite-grammar.mjs    # 447 Host / request-target values
node suite-lethal.mjs     # the ones that steered the call, against the shape that exits
```

Ports 4000, 4443, 4500-4507, 8080 and 8081 have to be free.
