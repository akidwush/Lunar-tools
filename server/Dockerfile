# TypeScript is compiled at image build time; production Node loads plain ESM.
FROM node:22-alpine AS compile
WORKDIR /app
COPY package.json ./
RUN npm install --no-audit --no-fund --ignore-scripts
COPY tsconfig.server-build.json ./
COPY server/ ./server/
COPY src/platform/contracts.d.ts ./src/platform/contracts.d.ts
RUN npx tsc -p tsconfig.server-build.json

FROM node:22-alpine
WORKDIR /app
COPY package.json ./
RUN node -e "const fs=require('node:fs');const p=JSON.parse(fs.readFileSync('package.json','utf8'));fs.writeFileSync('package.json',JSON.stringify({name:p.name,version:p.version,private:true,type:p.type,dependencies:{'@xmldom/xmldom':p.dependencies['@xmldom/xmldom'],sharp:p.dependencies.sharp}}))" \
 && npm install --omit=dev --no-audit --no-fund --ignore-scripts
RUN node --input-type=module -e "import sharp from 'sharp'; await sharp({create:{width:1,height:1,channels:3,background:'white'}}).png().toBuffer()"
COPY --from=compile /app/build-server/ ./server/
USER node
EXPOSE 3000
CMD ["node","server/index.js"]
