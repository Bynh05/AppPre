/**
 * Locket_Photobooth.js — Proxy toàn bộ /generateFilteredImage (khung + photobooth + filter AI)
 * sang Backend Vercel qua $httpClient.post + $done({ response }).
 */
(() => {
  const TARGET_URL = "https://hnyb05-locket.vercel.app/api/generateFilteredImage";
  const FORWARD_HEADERS = {
    authorization: "Authorization",
    "content-type": "Content-Type",
    "user-agent": "User-Agent",
    "accept-language": "Accept-Language",
    "x-firebase-appcheck": "x-firebase-appcheck",
  };

  function utf8ByteLength(str) {
    let bytes = 0;
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i);
      if (c < 0x80) bytes += 1;
      else if (c < 0x800) bytes += 2;
      else if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
        bytes += 4;
        i += 1;
      } else bytes += 3;
    }
    return bytes;
  }

  if (typeof $request === "undefined" || !$request || typeof $httpClient === "undefined") {
    return $done({});
  }

  const rawBody =
    typeof $request.body === "string"
      ? $request.body
      : $request.body
        ? JSON.stringify($request.body)
        : "{}";

  const headers = {
    "Content-Type": "application/json",
    "X-Hnyb05-Proxy": "httpclient-v5",
  };
  const srcHeaders = $request.headers || {};
  for (const key of Object.keys(srcHeaders)) {
    const canonical = FORWARD_HEADERS[key.toLowerCase()];
    if (canonical && srcHeaders[key] !== undefined && srcHeaders[key] !== null) {
      headers[canonical] = String(srcHeaders[key]);
    }
  }

  console.log(`[hnyb05-pb] forwarding ${rawBody.length} bytes to Vercel`);

  $httpClient.post(
    {
      url: TARGET_URL,
      headers,
      body: rawBody,
      timeout: 50,
    },
    (err, resp, data) => {
      const hasData = typeof data === "string" && data.length > 0;
      if (err || (!resp && !hasData)) {
        const errBody = JSON.stringify({
          error: "Proxy request to hnyb05 backend failed",
          detail: String(err || "empty response"),
        });
        console.log(`[hnyb05-pb] upstream error: ${String(err || "empty response")}`);
        return $done({
          response: {
            status: 502,
            headers: {
              "Content-Type": "application/json; charset=utf-8",
              "Content-Length": String(utf8ByteLength(errBody)),
              "Cache-Control": "no-store",
              "Access-Control-Allow-Origin": "*",
            },
            body: errBody,
          },
        });
      }

      const status = Number((resp && (resp.status || resp.statusCode)) || 200);
      const bodyStr = hasData ? data : "{}";
      console.log(
        `[hnyb05-pb] upstream status=${status} len=${bodyStr.length} preview=${bodyStr.slice(0, 64)}`,
      );
      return $done({
        response: {
          status,
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Content-Length": String(utf8ByteLength(bodyStr)),
            "Cache-Control": "no-store",
            "Access-Control-Allow-Origin": "*",
          },
          body: bodyStr,
        },
      });
    },
  );
})();
