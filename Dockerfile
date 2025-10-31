# Etapa 1: build
FROM node:20-alpine AS build
WORKDIR /app
RUN apk add --no-cache bash python3 make g++
COPY package*.json ./
RUN npm install
RUN npm install -g typescript vite
COPY . .
RUN npm run build

# Etapa 2: Nginx
FROM nginx:alpine
RUN rm -rf /usr/share/nginx/html/*
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/
COPY src/localhost+2.pem /etc/ssl/certs/
COPY src/localhost+2-key.pem /etc/ssl/private/
EXPOSE 5050
CMD ["nginx", "-g", "daemon off;"]
