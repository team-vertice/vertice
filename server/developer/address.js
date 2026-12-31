// Structured postal addresses for the developer panel. The request/edit form
// shows country-specific labels and the server validates the complete fields.
export class AddressError extends Error {
  constructor(message) {
    super(message);
    this.name = "AddressError";
  }
}

export const ADDRESS_FIELD_LABELS = {
  country: { pt: "País", en: "Country", es: "País" },
  postalCode: { pt: "Código postal", en: "Postal code", es: "Código postal" },
  street: { pt: "Rua / logradouro", en: "Street address", es: "Calle / dirección" },
  number: { pt: "Número", en: "Number", es: "Número" },
  complement: {
    pt: "Complemento (opcional)",
    en: "Complement (optional)",
    es: "Complemento (opcional)",
  },
  neighborhood: {
    pt: "Bairro / distrito",
    en: "Neighborhood / district",
    es: "Barrio / distrito",
  },
  city: { pt: "Cidade / localidade", en: "City", es: "Ciudad" },
  region: {
    pt: "Estado / província",
    en: "State / province",
    es: "Estado / provincia",
  },
};

function country(code, name, postalPattern, options = {}) {
  return {
    code,
    name,
    postalPattern,
    requireNeighborhood: Boolean(options.requireNeighborhood),
    labels: options.labels ?? {},
  };
}

export const ADDRESS_COUNTRIES = [
  country(
    "BR",
    { pt: "Brasil", en: "Brazil", es: "Brasil" },
    "^\\d{5}-?\\d{3}$",
    {
      requireNeighborhood: true,
      labels: {
        postalCode: { pt: "CEP", en: "Postal code", es: "Código postal" },
        region: { pt: "Estado (UF)", en: "State", es: "Estado" },
        neighborhood: { pt: "Bairro", en: "Neighborhood", es: "Barrio" },
      },
    },
  ),
  country(
    "PT",
    { pt: "Portugal", en: "Portugal", es: "Portugal" },
    "^\\d{4}-?\\d{3}$",
    {
      labels: {
        region: { pt: "Distrito", en: "District", es: "Distrito" },
        neighborhood: {
          pt: "Freguesia / bairro",
          en: "Parish / neighbourhood",
          es: "Freguesía / barrio",
        },
      },
    },
  ),
  country(
    "ES",
    { pt: "Espanha", en: "Spain", es: "España" },
    "^\\d{5}$",
    {
      labels: {
        region: { pt: "Província", en: "Province", es: "Provincia" },
        neighborhood: { pt: "Bairro / distrito", en: "Neighbourhood", es: "Barrio / distrito" },
      },
    },
  ),
  country(
    "US",
    { pt: "Estados Unidos", en: "United States", es: "Estados Unidos" },
    "^\\d{5}(-\\d{4})?$",
    {
      labels: {
        postalCode: { pt: "ZIP code", en: "ZIP code", es: "Código ZIP" },
        region: { pt: "Estado", en: "State", es: "Estado" },
        neighborhood: { pt: "Bairro", en: "Neighborhood", es: "Barrio" },
      },
    },
  ),
  country(
    "CA",
    { pt: "Canadá", en: "Canada", es: "Canadá" },
    "^[A-Za-z]\\d[A-Za-z][ -]?\\d[A-Za-z]\\d$",
    {
      labels: {
        postalCode: { pt: "Código postal", en: "Postal code", es: "Código postal" },
        region: { pt: "Província", en: "Province", es: "Provincia" },
      },
    },
  ),
  country(
    "GB",
    { pt: "Reino Unido", en: "United Kingdom", es: "Reino Unido" },
    "^[A-Za-z0-9][A-Za-z0-9 -]{4,9}$",
    {
      labels: {
        postalCode: { pt: "Postcode", en: "Postcode", es: "Código postal" },
        region: { pt: "Condado / região", en: "County / region", es: "Condado / región" },
        neighborhood: { pt: "Bairro", en: "Neighbourhood", es: "Barrio" },
      },
    },
  ),
  country(
    "MX",
    { pt: "México", en: "Mexico", es: "México" },
    "^\\d{5}$",
    {
      labels: {
        region: { pt: "Estado", en: "State", es: "Estado" },
        neighborhood: { pt: "Colônia", en: "Neighborhood", es: "Colonia" },
      },
    },
  ),
  country(
    "AR",
    { pt: "Argentina", en: "Argentina", es: "Argentina" },
    "^[A-Za-z]?\\d{4}[A-Za-z0-9]{0,3}$",
    {
      labels: {
        region: { pt: "Província", en: "Province", es: "Provincia" },
        neighborhood: { pt: "Bairro", en: "Neighbourhood", es: "Barrio" },
      },
    },
  ),
  country(
    "FR",
    { pt: "França", en: "France", es: "Francia" },
    "^\\d{5}$",
    {
      labels: {
        postalCode: { pt: "Code postal", en: "Postcode", es: "Código postal" },
        region: { pt: "Região", en: "Region", es: "Región" },
      },
    },
  ),
  country(
    "DE",
    { pt: "Alemanha", en: "Germany", es: "Alemania" },
    "^\\d{5}$",
    {
      labels: {
        postalCode: { pt: "Postleitzahl", en: "Postal code", es: "Código postal" },
        region: { pt: "Estado (Bundesland)", en: "State (Bundesland)", es: "Estado (Bundesland)" },
      },
    },
  ),
  country(
    "IT",
    { pt: "Itália", en: "Italy", es: "Italia" },
    "^\\d{5}$",
    {
      labels: {
        postalCode: { pt: "CAP", en: "Postcode", es: "Código postal" },
        region: { pt: "Província", en: "Province", es: "Provincia" },
      },
    },
  ),
  country(
    "JP",
    { pt: "Japão", en: "Japan", es: "Japón" },
    "^\\d{3}-?\\d{4}$",
    {
      labels: {
        region: { pt: "Província", en: "Prefecture", es: "Prefectura" },
        neighborhood: { pt: "Bairro", en: "Neighbourhood", es: "Barrio" },
      },
    },
  ),
  country(
    "AU",
    { pt: "Austrália", en: "Australia", es: "Australia" },
    "^\\d{4}$",
    {
      labels: {
        postalCode: { pt: "Postcode", en: "Postcode", es: "Código postal" },
        region: { pt: "Estado", en: "State", es: "Estado" },
        neighborhood: { pt: "Bairro", en: "Suburb", es: "Barrio" },
      },
    },
  ),
  country(
    "OTHER",
    { pt: "Outro país", en: "Other country", es: "Otro país" },
    null,
    {
      labels: {
        region: { pt: "Estado / província", en: "State / province", es: "Estado / provincia" },
      },
    },
  ),
];

export function findAddressCountry(code) {
  const clean = String(code ?? "").trim().toUpperCase();
  return ADDRESS_COUNTRIES.find((item) => item.code === clean) ?? null;
}

function cleanPart(value, max) {
  return String(value ?? "")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .trim()
    .slice(0, max);
}

export function addressDataOf(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return {
    country: String(value.country ?? "").trim().toUpperCase(),
    postalCode: String(value.postalCode ?? "").trim(),
    street: String(value.street ?? "").trim(),
    number: String(value.number ?? "").trim(),
    complement: String(value.complement ?? "").trim(),
    neighborhood: String(value.neighborhood ?? "").trim(),
    city: String(value.city ?? "").trim(),
    region: String(value.region ?? "").trim(),
  };
}

export function cleanAddress(value) {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new AddressError("Informe o endereço completo por país.");
  const countryCode = String(value.country ?? "").trim().toUpperCase();
  const meta = findAddressCountry(countryCode);
  if (!meta) throw new AddressError("Selecione o país.");
  const address = {
    country: meta.code,
    postalCode: cleanPart(value.postalCode, 24),
    street: cleanPart(value.street, 140),
    number: cleanPart(value.number, 24),
    complement: cleanPart(value.complement, 120),
    neighborhood: cleanPart(value.neighborhood, 120),
    city: cleanPart(value.city, 120),
    region: cleanPart(value.region, 120),
  };
  if (!address.postalCode) throw new AddressError("Informe o código postal.");
  if (meta.postalPattern) {
    const compact = address.postalCode.replace(/\s+/g, "");
    if (!new RegExp(meta.postalPattern, "i").test(compact))
      throw new AddressError(
        `Código postal inválido para ${meta.name.pt}.`,
      );
  }
  if (address.street.length < 2)
    throw new AddressError("Informe a rua / logradouro.");
  if (!address.number)
    throw new AddressError("Informe o número do endereço.");
  if (meta.requireNeighborhood && address.neighborhood.length < 2)
    throw new AddressError("Informe o bairro / distrito.");
  if (address.city.length < 2) throw new AddressError("Informe a cidade.");
  if (address.region.length < 2)
    throw new AddressError("Informe o estado / província / região.");
  return address;
}

export function formatAddress(value, lang = "pt") {
  if (!value) return "";
  if (typeof value === "string") return value.trim();
  const data = addressDataOf(value);
  if (!data) return "";
  const meta = findAddressCountry(data.country);
  const language = ["pt", "en", "es"].includes(lang) ? lang : "pt";
  const countryName = meta?.name?.[language] ?? meta?.name?.pt ?? data.country;
  const streetLine = [data.street, data.number].filter(Boolean).join(", ");
  const cityLine = [data.city, data.region].filter(Boolean).join(" - ");
  return [
    streetLine,
    data.complement,
    data.neighborhood,
    cityLine,
    data.postalCode,
    countryName,
  ]
    .filter(Boolean)
    .join(" · ");
}
