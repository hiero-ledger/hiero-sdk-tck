FROM node:22-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb

# Set working directory
WORKDIR /app

# Copy package files first for better caching
COPY package.json package-lock.json ./
RUN npm ci

# Environment Variables
ENV NETWORK=local \
    TEST="ALL" 

# Copy the rest of the application
COPY . .

RUN chown -R node:node /app
USER node

# Use the runner script
CMD ["npx", "ts-node", "--files", "/app/src/services/RunTestsInContainer.ts"]