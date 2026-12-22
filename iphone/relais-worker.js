// Relais Najlae pour iPhone (Cloudflare Worker)
// Il va chercher la liste et les vidéos du serveur IPTV à la place de l'iPhone,
// pour que Safari accepte de les lire (pages sécurisées « https », règles « CORS »).
// Seule la page Najlae qui connaît la clé ci-dessous peut s'en servir.

const KEY = "METTEZ-ICI-VOTRE-CLE";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
  "Access-Control-Allow-Headers": "*",
  "Access-Control-Expose-Headers": "*",
};

export default {
  async fetch(request) {
    if (request.method === "OPTIONS") return new Response(null, { headers: CORS });
    const me = new URL(request.url);
    if (me.searchParams.get("k") !== KEY) return new Response("Najlae relais", { status: 403, headers: CORS });
    const target = me.searchParams.get("u");
    if (!target || !/^https?:\/\//i.test(target)) return new Response("adresse manquante", { status: 400, headers: CORS });

    const h = new Headers();
    h.set("User-Agent", "VLC/3.0.20 LibVLC/3.0.20");
    const range = request.headers.get("Range");
    if (range) h.set("Range", range);

    let r;
    try {
      r = await fetch(target, { headers: h, redirect: "follow" });
    } catch (e) {
      return new Response("serveur injoignable : " + e.message, { status: 502, headers: CORS });
    }

    const type = (r.headers.get("Content-Type") || "").toLowerCase();
    const finalUrl = r.url || target;
    const isList = /mpegurl/.test(type) || /\.m3u8(\?|$)/i.test(new URL(finalUrl).pathname + new URL(finalUrl).search);

    const out = new Headers(CORS);
    for (const k of ["Content-Type", "Content-Length", "Content-Range", "Accept-Ranges", "Cache-Control"]) {
      const v = r.headers.get(k);
      if (v) out.set(k, v);
    }

    if (!isList) return new Response(r.body, { status: r.status, headers: out });

    // liste de lecture HLS : chaque morceau de vidéo repasse aussi par le relais
    const text = await r.text();
    const wrap = (u) => me.origin + "/?k=" + KEY + "&u=" + encodeURIComponent(new URL(u, finalUrl).href);
    const body = text.split(/\r?\n/).map((line) => {
      const t = line.trim();
      if (!t) return line;
      if (t.startsWith("#")) return line.replace(/URI="([^"]+)"/g, (_, u) => 'URI="' + wrap(u) + '"');
      return wrap(t);
    }).join("\n");
    out.set("Content-Type", "application/vnd.apple.mpegurl");
    out.delete("Content-Length");
    return new Response(body, { status: r.status, headers: out });
  },
};
