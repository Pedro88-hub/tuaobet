FROM node:20-alpine AS build

WORKDIR /app

ARG VITE_API_URL=http://localhost:3000
ENV VITE_API_URL=$VITE_API_URL
ARG VITE_TRUCO_SOCKET_URL=http://localhost:3011
ENV VITE_TRUCO_SOCKET_URL=$VITE_TRUCO_SOCKET_URL
ARG VITE_TRUCO_HTTP_URL=http://localhost:3011
ENV VITE_TRUCO_HTTP_URL=$VITE_TRUCO_HTTP_URL

COPY package.json package-lock.json* ./
RUN npm ci

COPY . .
RUN npm run build

FROM nginx:alpine

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80
