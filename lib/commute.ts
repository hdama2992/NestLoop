import type { TimeBand, TravelMode } from "@/lib/nestloop-ai";

export type Coordinates = { latitude: number; longitude: number };

export type ApproximateLocation = Coordinates & {
  label: string;
  provider: "mapbox" | "locality";
  precision: "locality";
};

export type CommuteResult = {
  anchorLabel: string;
  listingLabel: string;
  distanceKm: number;
  durationMinutes: number;
  mode: TravelMode;
  timeBand: TimeBand;
  provider: "mapbox" | "estimated";
  privacy: "approximate";
  note: string;
};

type CommuteOptions = {
  anchorLabel: string;
  listingLabel: string;
  mode: TravelMode;
  timeBand: TimeBand;
  mapboxAccessToken?: string;
  listingCoordinates?: Coordinates;
};

const BENGALURU_COORDINATES: Record<string, Coordinates> = {
  ecoworld: { latitude: 12.9255, longitude: 77.6895 },
  "embassy techvillage": { latitude: 12.9252, longitude: 77.6902 },
  bellandur: { latitude: 12.9304, longitude: 77.6784 },
  "green glen": { latitude: 12.9288, longitude: 77.6747 },
  kadubeesanahalli: { latitude: 12.9391, longitude: 77.6948 },
  panathur: { latitude: 12.9357, longitude: 77.7022 },
  "hsr layout": { latitude: 12.9116, longitude: 77.6389 },
  marathahalli: { latitude: 12.9592, longitude: 77.6974 },
};

export function sanitizedLocationLabel(value: string) {
  const noUnitNumbers = value
    .replace(/\b(?:flat|unit|house|door|apartment|apt|no\.?)\s*[-:#]?\s*\w+/gi, "")
    .replace(/\b\d{2,}[a-z]?\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  return (noUnitNumbers || "Selected area").slice(0, 80);
}

function knownCoordinates(label: string) {
  const normalized = label.toLowerCase();
  for (const [name, coordinates] of Object.entries(BENGALURU_COORDINATES)) {
    if (normalized.includes(name)) return coordinates;
  }
  return null;
}

export function haversineKm(a: Coordinates, b: Coordinates) {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const radiusKm = 6371;
  const latitudeDelta = radians(b.latitude - a.latitude);
  const longitudeDelta = radians(b.longitude - a.longitude);
  const latitude1 = radians(a.latitude);
  const latitude2 = radians(b.latitude);
  const value =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(latitude1) *
      Math.cos(latitude2) *
      Math.sin(longitudeDelta / 2) ** 2;
  return radiusKm * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
}

function estimatedDuration(distanceKm: number, mode: TravelMode, band: TimeBand) {
  const speedKph: Record<TravelMode, number> = {
    driving: 18,
    transit: 14,
    walking: 4.7,
    cycling: 12,
  };
  const trafficFactor =
    mode === "driving" || mode === "transit"
      ? band === "morning" || band === "evening"
        ? 1.38
        : band === "off_peak"
          ? 0.9
          : 1
      : 1;
  return Math.max(2, Math.round((distanceKm / speedKph[mode]) * 60 * trafficFactor));
}

async function mapboxGeocode(
  label: string,
  accessToken: string,
): Promise<Coordinates | null> {
  const url = new URL("https://api.mapbox.com/search/geocode/v6/forward");
  url.searchParams.set("q", `${sanitizedLocationLabel(label)}, Bengaluru, Karnataka, India`);
  url.searchParams.set("country", "in");
  url.searchParams.set("limit", "1");
  url.searchParams.set("autocomplete", "false");
  url.searchParams.set("access_token", accessToken);
  const response = await fetch(url);
  if (!response.ok) return null;
  const payload = (await response.json()) as {
    features?: Array<{ geometry?: { coordinates?: [number, number] } }>;
  };
  const coordinates = payload.features?.[0]?.geometry?.coordinates;
  return coordinates
    ? { longitude: coordinates[0], latitude: coordinates[1] }
    : null;
}

export async function geocodeApproximateLocation(
  label: string,
  accessToken?: string,
): Promise<ApproximateLocation | null> {
  const sanitized = sanitizedLocationLabel(label);
  const known = knownCoordinates(sanitized);
  if (known) {
    return {
      ...known,
      label: sanitized,
      provider: "locality",
      precision: "locality",
    };
  }
  if (!accessToken) return null;
  const geocoded = await mapboxGeocode(sanitized, accessToken);
  return geocoded
    ? {
        ...geocoded,
        label: sanitized,
        provider: "mapbox",
        precision: "locality",
      }
    : null;
}

async function mapboxRoute(
  origin: Coordinates,
  destination: Coordinates,
  mode: TravelMode,
  timeBand: TimeBand,
  accessToken: string,
) {
  if (mode === "transit") return null;
  const profile =
    mode === "driving"
      ? timeBand === "now" || timeBand === "morning" || timeBand === "evening"
        ? "driving-traffic"
        : "driving"
      : mode;
  const coordinates =
    `${origin.longitude},${origin.latitude};` +
    `${destination.longitude},${destination.latitude}`;
  const url = new URL(
    `https://api.mapbox.com/directions/v5/mapbox/${profile}/${coordinates}`,
  );
  url.searchParams.set("access_token", accessToken);
  url.searchParams.set("overview", "false");
  if (profile === "driving-traffic") {
    if (timeBand === "now") {
      url.searchParams.set("depart_at", "now");
    } else {
      const targetHour = timeBand === "morning" ? 9 : 18;
      const formatter = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Kolkata",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        hourCycle: "h23",
      });
      const parts = Object.fromEntries(
        formatter
          .formatToParts(new Date())
          .filter((part) => part.type !== "literal")
          .map((part) => [part.type, part.value]),
      );
      const todayUtc = Date.UTC(
        Number(parts.year),
        Number(parts.month) - 1,
        Number(parts.day),
      );
      const targetDate =
        Number(parts.hour) >= targetHour
          ? new Date(todayUtc + 24 * 60 * 60 * 1000)
          : new Date(todayUtc);
      const date = targetDate.toISOString().slice(0, 10);
      url.searchParams.set(
        "depart_at",
        `${date}T${String(targetHour).padStart(2, "0")}:00+05:30`,
      );
    }
  }
  const response = await fetch(url);
  if (!response.ok) return null;
  const payload = (await response.json()) as {
    routes?: Array<{ distance?: number; duration?: number }>;
  };
  const route = payload.routes?.[0];
  return route?.distance && route.duration
    ? {
        distanceKm: route.distance / 1000,
        durationMinutes: route.duration / 60,
      }
    : null;
}

export async function calculateCommute(
  options: CommuteOptions,
): Promise<CommuteResult> {
  const anchorLabel = sanitizedLocationLabel(options.anchorLabel);
  const listingLabel = sanitizedLocationLabel(options.listingLabel);
  let origin = options.listingCoordinates ?? knownCoordinates(listingLabel);
  let destination = knownCoordinates(anchorLabel);

  if (options.mapboxAccessToken) {
    const [geocodedOrigin, geocodedDestination] = await Promise.all([
      origin
        ? Promise.resolve(origin)
        : mapboxGeocode(listingLabel, options.mapboxAccessToken),
      destination
        ? Promise.resolve(destination)
        : mapboxGeocode(anchorLabel, options.mapboxAccessToken),
    ]);
    origin = geocodedOrigin;
    destination = geocodedDestination;
    if (origin && destination) {
      const routed = await mapboxRoute(
        origin,
        destination,
        options.mode,
        options.timeBand,
        options.mapboxAccessToken,
      );
      if (routed) {
        return {
          anchorLabel,
          listingLabel,
          distanceKm: Math.round(routed.distanceKm * 10) / 10,
          durationMinutes: Math.max(1, Math.round(routed.durationMinutes)),
          mode: options.mode,
          timeBand: options.timeBand,
          provider: "mapbox",
          privacy: "approximate",
          note: "Route uses approximate area coordinates; exact home and anchor coordinates are not returned.",
        };
      }
    }
  }

  origin ??= knownCoordinates(listingLabel) ?? BENGALURU_COORDINATES.bellandur;
  destination ??=
    knownCoordinates(anchorLabel) ?? BENGALURU_COORDINATES.ecoworld;
  const straightLineKm = haversineKm(origin, destination);
  const roadFactor =
    options.mode === "walking" ? 1.18 : options.mode === "cycling" ? 1.22 : 1.32;
  const distanceKm = Math.max(0.6, straightLineKm * roadFactor);
  return {
    anchorLabel,
    listingLabel,
    distanceKm: Math.round(distanceKm * 10) / 10,
    durationMinutes: estimatedDuration(distanceKm, options.mode, options.timeBand),
    mode: options.mode,
    timeBand: options.timeBand,
    provider: "estimated",
    privacy: "approximate",
    note:
      options.mode === "transit"
        ? "Transit is an area-level estimate until a transit routing provider is configured."
        : "Area-level estimate; configure Mapbox for live routed travel time.",
  };
}
