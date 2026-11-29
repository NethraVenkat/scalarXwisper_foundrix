# Round 2: build the React app, serve it with nginx (see docker-compose.yml)
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# The browser talks to the services through the ports published by compose.
ARG VITE_API_BASE_URL=http://localhost:3000/api/v2
ARG VITE_API_URL=http://localhost:3000
ARG VITE_COPILOT_BASE_URL=http://localhost:8001
ARG VITE_FOCUS_MODE=false
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL VITE_API_URL=$VITE_API_URL VITE_COPILOT_BASE_URL=$VITE_COPILOT_BASE_URL \
    VITE_MOCK_MODE=false VITE_SHOW_VOICE_PANEL=true VITE_WAKE_WORD=false VITE_VOICE_EVERYWHERE=false VITE_FOCUS_MODE=${VITE_FOCUS_MODE}
RUN rm -f .env.local && npm run build

FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
