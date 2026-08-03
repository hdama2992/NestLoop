export type TravelMode = "driving" | "transit" | "walking" | "cycling";
export type TimeBand = "now" | "morning" | "evening" | "off_peak";

export type SearchInterpretation = {
  mustHaves: string[];
  preferences: string[];
  budgetRupees: number | null;
  roomType: string;
  commuteAnchor: {
    label: string;
    query: string;
    privacy: "approximate";
  } | null;
  travelMode: TravelMode;
  timeBand: TimeBand;
  warnings: string[];
  confidence: number;
  source: "openai" | "fallback";
};

export type EvidenceState =
  | "ai_detected"
  | "owner_confirmed"
  | "not_photo_supported";

export type EvidencePhoto = {
  id: string;
  url: string;
  aiLabels: string[];
  ownerLabels: string[];
  rejectedAiLabels: string[];
  confidence: number;
  duplicateOf: string | null;
};

export type EvidenceClaim = {
  key: string;
  label: string;
  requiredCount: number;
  supportedCount: number;
  state: EvidenceState;
  supportingPhotoIds: string[];
};

export type EvidenceReview = {
  version: 1;
  source: "openai" | "fallback";
  photos: EvidencePhoto[];
  claims: EvidenceClaim[];
  missingWarnings: string[];
  contradictions: string[];
  completenessScore: number;
  checkedAt: number;
};

type OpenAIConfig = {
  apiKey?: string;
  model?: string;
};

type VisionInput = {
  id: string;
  url: string;
  imageUrl?: string;
  contentHash?: string;
  ownerLabels?: string[];
  rejectedAiLabels?: string[];
};

const SEARCH_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "mustHaves",
    "preferences",
    "budgetRupees",
    "roomType",
    "commuteAnchor",
    "travelMode",
    "timeBand",
    "warnings",
    "confidence",
  ],
  properties: {
    mustHaves: { type: "array", items: { type: "string" }, maxItems: 12 },
    preferences: { type: "array", items: { type: "string" }, maxItems: 12 },
    budgetRupees: { type: ["number", "null"] },
    roomType: { type: "string" },
    commuteAnchor: {
      anyOf: [
        {
          type: "object",
          additionalProperties: false,
          required: ["label", "query"],
          properties: {
            label: { type: "string" },
            query: { type: "string" },
          },
        },
        { type: "null" },
      ],
    },
    travelMode: {
      type: "string",
      enum: ["driving", "transit", "walking", "cycling"],
    },
    timeBand: {
      type: "string",
      enum: ["now", "morning", "evening", "off_peak"],
    },
    warnings: { type: "array", items: { type: "string" }, maxItems: 8 },
    confidence: { type: "number", minimum: 0, maximum: 1 },
  },
} as const;

const VISION_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["photos", "contradictions"],
  properties: {
    photos: {
      type: "array",
      maxItems: 8,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "labels", "confidence"],
        properties: {
          id: { type: "string" },
          labels: {
            type: "array",
            maxItems: 8,
            items: {
              type: "string",
              enum: [
                "private_room",
                "balcony",
                "bathroom",
                "living_room",
                "kitchen",
                "bed",
                "wardrobe",
                "desk",
                "window",
                "other",
              ],
            },
          },
          confidence: { type: "number", minimum: 0, maximum: 1 },
        },
      },
    },
    contradictions: {
      type: "array",
      maxItems: 8,
      items: { type: "string" },
    },
  },
} as const;

function unique(items: string[]) {
  return [...new Set(items.map((item) => item.trim()).filter(Boolean))];
}

function titleCase(value: string) {
  return value
    .replaceAll("_", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function responseText(response: Record<string, unknown>) {
  if (typeof response.output_text === "string") return response.output_text;
  const output = Array.isArray(response.output) ? response.output : [];
  for (const item of output) {
    if (!item || typeof item !== "object") continue;
    const content = Array.isArray((item as { content?: unknown }).content)
      ? (item as { content: unknown[] }).content
      : [];
    for (const part of content) {
      if (
        part &&
        typeof part === "object" &&
        "text" in part &&
        typeof (part as { text?: unknown }).text === "string"
      ) {
        return (part as { text: string }).text;
      }
    }
  }
  throw new Error("OpenAI returned no structured text.");
}

async function structuredResponse<T>(
  config: OpenAIConfig,
  name: string,
  schema: object,
  instructions: string,
  content: Array<Record<string, unknown>>,
): Promise<T | null> {
  if (!config.apiKey) return null;
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      authorization: `Bearer ${config.apiKey}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: config.model ?? "gpt-5.6-terra",
      store: false,
      instructions,
      input: [{ role: "user", content }],
      text: {
        format: {
          type: "json_schema",
          name,
          strict: true,
          schema,
        },
      },
    }),
  });
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`OpenAI request failed (${response.status}): ${detail.slice(0, 240)}`);
  }
  const payload = (await response.json()) as Record<string, unknown>;
  return JSON.parse(responseText(payload)) as T;
}

export function fallbackSearchInterpretation(query: string): SearchInterpretation {
  const normalized = query.toLowerCase();
  const budgetMatch = normalized.match(
    /(?:under|below|up to|within|max(?:imum)?)\s*(?:a total of\s*)?₹?\s*([\d,]+)/,
  );
  const distanceMatch = normalized.match(/(?:within|under)\s*([\d.]+)\s*km/);
  const localityMatch = query.match(
    /(?:near|close to|around|commute to)\s+([a-z][a-z0-9 &.'-]{2,50}?)(?:,| with| under| within| by| and|\.|$)/i,
  );
  const anchor = localityMatch?.[1]?.trim() ??
    (normalized.includes("ecoworld") ? "Ecoworld" : "");
  const mustHaves = [
    normalized.includes("private room") ? "Private room" : null,
    normalized.includes("furnished") ? "Fully furnished room" : null,
    /private balcony|own balcony/.test(normalized) ? "Private balcony" : null,
    /attached bath|attached bathroom|private bathroom/.test(normalized)
      ? "Attached bathroom"
      : null,
    budgetMatch
      ? `Total up to ₹${Number(budgetMatch[1].replaceAll(",", "")).toLocaleString("en-IN")}`
      : null,
    distanceMatch && anchor
      ? `Within ${distanceMatch[1]} km of ${anchor}`
      : null,
  ].filter((item): item is string => Boolean(item));
  const preferences = [
    /sunlight|sunny|bright|natural light/.test(normalized)
      ? "Good sunlight"
      : null,
    /quiet|calm|peaceful/.test(normalized) ? "Quiet household" : null,
    /working professional/.test(normalized) ? "Working professionals" : null,
    anchor && !distanceMatch ? `Near ${anchor}` : null,
  ].filter((item): item is string => Boolean(item));
  const travelMode: TravelMode = /walk|walking/.test(normalized)
    ? "walking"
    : /cycle|cycling|bicycle/.test(normalized)
      ? "cycling"
      : /bus|metro|transit|public transport/.test(normalized)
        ? "transit"
        : "driving";
  const timeBand: TimeBand = /morning|am commute/.test(normalized)
    ? "morning"
    : /evening|pm commute/.test(normalized)
      ? "evening"
      : "now";
  return {
    mustHaves: mustHaves.length ? mustHaves : ["Private room"],
    preferences,
    budgetRupees: budgetMatch
      ? Number(budgetMatch[1].replaceAll(",", ""))
      : null,
    roomType: normalized.includes("private room") ? "Private room" : "Room",
    commuteAnchor: anchor
      ? {
          label: anchor,
          query: `${anchor}, Bengaluru, Karnataka`,
          privacy: "approximate",
        }
      : null,
    travelMode,
    timeBand,
    warnings: anchor
      ? []
      : ["Add a commute landmark to compare distance and travel time."],
    confidence: 0.72,
    source: "fallback",
  };
}

export async function interpretSearch(
  query: string,
  config: OpenAIConfig,
): Promise<SearchInterpretation> {
  const fallback = fallbackSearchInterpretation(query);
  try {
    const result = await structuredResponse<Omit<SearchInterpretation, "source"> & {
      commuteAnchor: { label: string; query: string } | null;
    }>(
      config,
      "nestloop_search_requirements",
      SEARCH_SCHEMA,
      [
        "Extract housing requirements for an occupied-home room marketplace in Bengaluru.",
        "Must-haves are hard constraints explicitly required by the seeker.",
        "Preferences improve ranking but must never exclude a listing.",
        "Do not invent requirements. Normalize prices to monthly Indian rupees.",
        "A commute anchor is a landmark/locality, never a private exact address.",
        "Return short user-editable labels. Put ambiguity in warnings.",
      ].join(" "),
      [{ type: "input_text", text: query }],
    );
    if (!result) return fallback;
    return {
      ...result,
      mustHaves: unique(result.mustHaves).slice(0, 12),
      preferences: unique(result.preferences).slice(0, 12),
      budgetRupees:
        typeof result.budgetRupees === "number" && result.budgetRupees > 0
          ? Math.round(result.budgetRupees)
          : null,
      commuteAnchor: result.commuteAnchor
        ? { ...result.commuteAnchor, privacy: "approximate" }
        : null,
      confidence: Math.max(0, Math.min(1, result.confidence)),
      source: "openai",
    };
  } catch (error) {
    console.error(
      "NestLoop OpenAI search extraction failed:",
      error instanceof Error ? error.message : "Unknown OpenAI error",
    );
    return {
      ...fallback,
      warnings: unique([
        ...fallback.warnings,
        "AI extraction was unavailable, so NestLoop used its local parser.",
      ]),
    };
  }
}

type RawVisionResult = {
  photos: Array<{ id: string; labels: string[]; confidence: number }>;
  contradictions: string[];
};

function claimsFromListing(
  sourceText: string,
  facts: {
    privateBath?: boolean;
    privateBalcony?: boolean;
    furnished?: boolean;
  },
) {
  const normalized = sourceText.toLowerCase();
  return [
    { key: "private_room", label: "Private room", requiredCount: 2, active: true },
    {
      key: "balcony",
      label: "Private room balcony",
      requiredCount: 1,
      active: Boolean(facts.privateBalcony) || normalized.includes("balcony"),
    },
    {
      key: "bathroom",
      label: "Private room washroom",
      requiredCount: 1,
      active:
        Boolean(facts.privateBath) ||
        /attached bath|attached bathroom|private bathroom/.test(normalized),
    },
    {
      key: "living_room",
      label: "Living room",
      requiredCount: 1,
      active: /living room|hall|common area/.test(normalized),
    },
    {
      key: "kitchen",
      label: "Kitchen",
      requiredCount: 1,
      active: /kitchen|cooking/.test(normalized),
    },
    {
      key: "furnished",
      label: "Furnished room",
      requiredCount: 1,
      active: Boolean(facts.furnished) || normalized.includes("furnished"),
    },
  ].filter((claim) => claim.active);
}

function labelSupportsClaim(label: string, claimKey: string) {
  if (claimKey === "furnished") {
    return ["bed", "wardrobe", "desk", "private_room"].includes(label);
  }
  return label === claimKey;
}

export async function analyzeListingEvidence(options: {
  sourceText: string;
  facts: {
    privateBath?: boolean;
    privateBalcony?: boolean;
    furnished?: boolean;
  };
  photos: VisionInput[];
  confirmedClaimKeys?: string[];
  config: OpenAIConfig;
}): Promise<EvidenceReview> {
  const normalizedClaims = options.sourceText.toLowerCase();
  const deterministicContradictions = [
    /private balcony|own balcony/.test(normalizedClaims) &&
    options.facts.privateBalcony === false
      ? "The post says the balcony is private, but the edited listing says it is not."
      : null,
    /no balcony/.test(normalizedClaims) && options.facts.privateBalcony === true
      ? "The post says there is no balcony, but the edited listing marks a private balcony."
      : null,
    /attached bath|attached bathroom|private bathroom/.test(normalizedClaims) &&
    options.facts.privateBath === false
      ? "The post claims a private/attached bathroom, but the edited listing says it is shared."
      : null,
    /shared bathroom|shared bath/.test(normalizedClaims) &&
    options.facts.privateBath === true
      ? "The post says the bathroom is shared, but the edited listing marks it private."
      : null,
    normalizedClaims.includes("furnished") && options.facts.furnished === false
      ? "The post says furnished, but the edited listing says unfurnished."
      : null,
  ].filter((item): item is string => Boolean(item));
  const seenUrls = new Map<string, string>();
  const seenHashes = new Map<string, string>();
  const duplicateOf = new Map<string, string>();
  for (const photo of options.photos) {
    const normalizedUrl = photo.url.trim().toLowerCase();
    const existing = seenUrls.get(normalizedUrl);
    const existingHash = photo.contentHash
      ? seenHashes.get(photo.contentHash)
      : undefined;
    if (existing || existingHash) {
      duplicateOf.set(photo.id, existing ?? existingHash!);
    } else {
      seenUrls.set(normalizedUrl, photo.id);
      if (photo.contentHash) seenHashes.set(photo.contentHash, photo.id);
    }
  }

  let raw: RawVisionResult | null = null;
  try {
    const content: Array<Record<string, unknown>> = [
      {
        type: "input_text",
        text:
          `Listing claim text:\n${options.sourceText.slice(0, 4000)}\n\n` +
          "Classify only clearly visible spaces/features. A room photo may have private_room plus furniture labels. " +
          "Do not infer ownership or private access from appearance. Use each supplied photo id exactly once.",
      },
    ];
    for (const photo of options.photos) {
      if (photo.imageUrl) {
        content.push({ type: "input_text", text: `Photo id: ${photo.id}` });
        content.push({
          type: "input_image",
          image_url: photo.imageUrl,
          detail: "low",
        });
      }
    }
    raw = await structuredResponse<RawVisionResult>(
      options.config,
      "nestloop_listing_photo_evidence",
      VISION_SCHEMA,
      "You verify housing listing photos. Label only visible evidence, not marketing claims. Flag clear contradictions. Empty labels are valid when a photo is unclear.",
      content,
    );
  } catch {
    raw = null;
  }

  const rawById = new Map((raw?.photos ?? []).map((photo) => [photo.id, photo]));
  const photos: EvidencePhoto[] = options.photos.map((photo) => {
    const detected = rawById.get(photo.id);
    return {
      id: photo.id,
      url: photo.url,
      aiLabels: unique(detected?.labels ?? []),
      ownerLabels: unique(photo.ownerLabels ?? []),
      rejectedAiLabels: unique(photo.rejectedAiLabels ?? []),
      confidence: detected?.confidence ?? 0,
      duplicateOf: duplicateOf.get(photo.id) ?? null,
    };
  });

  const confirmed = new Set(options.confirmedClaimKeys ?? []);
  const claims: EvidenceClaim[] = claimsFromListing(
    options.sourceText,
    options.facts,
  ).map((claim) => {
    const supportingPhotos = photos.filter(
      (photo) =>
        !photo.duplicateOf &&
        [
          ...photo.aiLabels.filter(
            (label) => !photo.rejectedAiLabels.includes(label),
          ),
          ...photo.ownerLabels,
        ].some((label) =>
          labelSupportsClaim(label, claim.key),
        ),
    );
    const hasOwnerCorrection = supportingPhotos.some((photo) =>
      photo.ownerLabels.some((label) => labelSupportsClaim(label, claim.key)),
    );
    const state: EvidenceState =
      supportingPhotos.length < claim.requiredCount
        ? "not_photo_supported"
        : confirmed.has(claim.key) || hasOwnerCorrection
          ? "owner_confirmed"
          : "ai_detected";
    return {
      key: claim.key,
      label: claim.label,
      requiredCount: claim.requiredCount,
      supportedCount: supportingPhotos.length,
      state,
      supportingPhotoIds: supportingPhotos.map((photo) => photo.id),
    };
  });
  const totalRequired = claims.reduce((sum, claim) => sum + claim.requiredCount, 0);
  const totalSupported = claims.reduce(
    (sum, claim) => sum + Math.min(claim.supportedCount, claim.requiredCount),
    0,
  );
  const missingWarnings = claims
    .filter((claim) => claim.supportedCount < claim.requiredCount)
    .map(
      (claim) =>
        `${claim.label}: add ${claim.requiredCount - claim.supportedCount} more supporting photo${
          claim.requiredCount - claim.supportedCount === 1 ? "" : "s"
        }.`,
    );
  const duplicateWarnings = photos
    .filter((photo) => photo.duplicateOf)
    .map((photo) => `Photo ${photo.id} duplicates ${photo.duplicateOf} and is not counted twice.`);
  return {
    version: 1,
    source: raw ? "openai" : "fallback",
    photos,
    claims,
    missingWarnings: [...missingWarnings, ...duplicateWarnings],
    contradictions: unique([
      ...deterministicContradictions,
      ...(raw?.contradictions ?? []),
    ]),
    completenessScore: totalRequired
      ? Math.round((totalSupported / totalRequired) * 100)
      : 100,
    checkedAt: Date.now(),
  };
}

export function evidenceLabel(label: string) {
  return titleCase(label);
}
