const STYLE_URL = "https://tiles.stadiamaps.com/styles/alidade_smooth.json";

/**
 * The Stadia style URL. Browsers authenticate by domain (and localhost needs
 * nothing), so a key is only added where one is set, such as on preview
 * deployments whose addresses aren't registered.
 */
export function mapStyleUrl(apiKey: string | undefined): string {
  return apiKey
    ? `${STYLE_URL}?api_key=${encodeURIComponent(apiKey)}`
    : STYLE_URL;
}
