// Gera um par de chaves VAPID para o Web Push. Uso: npm run vapid
import { createRequire } from "node:module";

// web-push é CommonJS: carregar com require evita depender de como o Node expõe o default.
const webpush = createRequire(import.meta.url)("web-push");
const { publicKey, privateKey } = webpush.generateVAPIDKeys();
console.log("Adicione ao .env.local (ou às variáveis do seu provedor):\n");
console.log(`NEXT_PUBLIC_VAPID_PUBLIC_KEY=${publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${privateKey}`);
