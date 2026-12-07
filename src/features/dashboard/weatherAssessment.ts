export type FreezingPrecipitationCode = "FZRA" | "FZDZ";
export type OperationalWeatherHazardCode = FreezingPrecipitationCode | "TS" | "SQ";
export type OperationalWeatherHazard = {
  code: OperationalWeatherHazardCode;
  label: string;
};

function currentWeatherTokens(rawMetar: string, reportedWeather = "") {
  return `${rawMetar} ${reportedWeather}`
    .toUpperCase()
    .split(/\s+/)
    .filter(Boolean)
    .filter((token) => !token.startsWith("RE"));
}

export function freezingPrecipitationCodes(
  rawMetar: string,
  reportedWeather = "",
): FreezingPrecipitationCode[] {
  const tokens = currentWeatherTokens(rawMetar, reportedWeather);

  const codes = new Set<FreezingPrecipitationCode>();
  for (const token of tokens) {
    if (token.includes("FZRA")) codes.add("FZRA");
    if (token.includes("FZDZ")) codes.add("FZDZ");
  }
  return [...codes];
}

export function operationalWeatherHazards(
  rawMetar: string,
  reportedWeather = "",
): OperationalWeatherHazard[] {
  const tokens = currentWeatherTokens(rawMetar, reportedWeather);
  const hazards = new Map<OperationalWeatherHazardCode, string>();

  for (const code of freezingPrecipitationCodes(rawMetar, reportedWeather)) {
    hazards.set(code, code === "FZRA" ? "pluie verglaçante" : "bruine verglaçante");
  }
  if (tokens.some((token) => token.includes("TS"))) hazards.set("TS", "orage");
  if (tokens.some((token) => token.includes("SQ"))) hazards.set("SQ", "ligne de grain");

  return [...hazards].map(([code, label]) => ({ code, label }));
}
