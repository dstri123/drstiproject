# ---- Build stage ----
FROM node:20-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --legacy-peer-deps --no-audit --no-fund

COPY . .

# Baked into the JS bundle at build time — these are the URLs the *browser* uses.
ARG REACT_APP_API_URL=http://localhost:8000
ARG REACT_APP_SEGMENTATION_URL=http://localhost:8001
ENV REACT_APP_API_URL=$REACT_APP_API_URL \
    REACT_APP_SEGMENTATION_URL=$REACT_APP_SEGMENTATION_URL \
    GENERATE_SOURCEMAP=false \
    NODE_OPTIONS=--max-old-space-size=4096

RUN npm run build

# ---- Serve stage ----
FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/build /usr/share/nginx/html
EXPOSE 80
