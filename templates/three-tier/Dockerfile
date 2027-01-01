FROM node:22-alpine
WORKDIR /app
COPY --chmod=0644 app.js .
USER node
HEALTHCHECK --interval=5s --timeout=3s --retries=5 CMD wget -qO- http://127.0.0.1:3000/health || exit 1
CMD ["node", "app.js"]
