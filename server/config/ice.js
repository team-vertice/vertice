const fallbackIceServers = [
  {
    urls: ["stun:stun.l.google.com:19302"],
  },
  { urls: ["stun:stun.cloudflare.com:3478"] },
];

export async function generateCloudflareTurnCredentials() {
  const CLOUDFLARE_TURN_KEY_ID = process.env.CLOUDFLARE_TURN_KEY_ID;
  const CLOUDFLARE_TURN_API_TOKEN = process.env.CLOUDFLARE_TURN_API_TOKEN;

  if (!CLOUDFLARE_TURN_API_TOKEN && !CLOUDFLARE_TURN_KEY_ID) {
    return false;
  }

  const response = await fetch(
    `https://rtc.live.cloudflare.com/v1/turn/keys/${CLOUDFLARE_TURN_KEY_ID}/credentials/generate-ice-servers`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${CLOUDFLARE_TURN_API_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        ttl: 3600,
      }),
    },
  );

  if (!response.ok) {
    throw new Error(`Failed to generate TURN credentials: ${response.status}`);
  }

  return response.json();
}

export async function getIceServers() {
  try {
    const cloudflareTurnCredentials = await generateCloudflareTurnCredentials();
    if (cloudflareTurnCredentials) return cloudflareTurnCredentials;
  } catch (error) {
    if (process.env.ICE_SERVERS_JSON) {
      try {
        const parsed = JSON.parse(process.env.ICE_SERVERS_JSON);

        if (Array.isArray(parsed) && parsed.length) return parsed;

        console.warn(
          "ICE_SERVERS_JSON must be a non-empty list; using default STUN.",
        );
      } catch {
        console.warn(
          "Invalid ICE_SERVERS_JSON; using automatic ICE configuration.",
        );
      }
    }

    const turnUrls = String(process.env.TURN_URL || "")
      .split(",")
      .map((url) => url.trim())
      .filter(Boolean);

    const turnUser = String(process.env.TURN_USER || "").trim();
    const turnPassword = String(process.env.TURN_PASSWORD || "");

    if (turnUrls.length && turnUser && turnPassword) {
      return [
        ...fallbackIceServers,
        {
          urls: turnUrls,
          username: turnUser,
          credential: turnPassword,
        },
      ];
    }

    if (turnUrls.length || turnUser || turnPassword) {
      console.warn(
        "Incomplete TURN configuration; set TURN_URL, TURN_USER and TURN_PASSWORD together.",
      );
    }

    return fallbackIceServers;
  }
}
