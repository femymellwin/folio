import https from "node:https";
import tls from "node:tls";

// Match the supported macOS launcher even when Next is started directly.
// Keep Node's defaults/extra roots and hostname/certificate verification.
export function jiraTlsAgent() {
  const getCertificates = (tls as typeof tls & { getCACertificates?: (type: "default" | "system") => string[] }).getCACertificates;
  return process.platform === "darwin" && getCertificates
    ? new https.Agent({ keepAlive: true, rejectUnauthorized: true, ca: [...new Set([...getCertificates("default"), ...getCertificates("system")])] })
    : new https.Agent({ keepAlive: true, rejectUnauthorized: true });
}
export const jiraAgent = jiraTlsAgent();
