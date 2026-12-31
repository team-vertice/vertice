import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { AddressError, cleanAddress, formatAddress } from "./address.js";

describe("developer address by country", () => {
  it("validates and formats complete addresses per country", () => {
    const br = cleanAddress({
      country: "br",
      postalCode: "01000-000",
      street: "Rua das Flores",
      number: "123",
      complement: "Sala 4",
      neighborhood: "Centro",
      city: "São Paulo",
      region: "SP",
    });
    assert.equal(br.country, "BR");
    const formatted = formatAddress(br, "en");
    assert.match(formatted, /Rua das Flores, 123/);
    assert.match(formatted, /Centro/);
    assert.match(formatted, /São Paulo - SP/);
    assert.match(formatted, /01000-000/);
    assert.match(formatted, /Brazil/);
    assert.match(formatAddress(br, "pt"), /Brasil/);
    assert.match(formatAddress(br, "es"), /Brasil/);

    const us = cleanAddress({
      country: "US",
      postalCode: "94105-1234",
      street: "Market St",
      number: "100",
      neighborhood: "",
      city: "San Francisco",
      region: "CA",
    });
    assert.equal(us.country, "US");

    const pt = cleanAddress({
      country: "PT",
      postalCode: "1000-100",
      street: "Avenida da Liberdade",
      number: "42",
      neighborhood: "",
      city: "Lisboa",
      region: "Lisboa",
    });
    assert.equal(pt.postalCode, "1000-100");
  });

  it("rejects missing fields, bad postal codes and legacy strings", () => {
    assert.throws(
      () => cleanAddress("Rua antiga, 1"),
      (error) => error instanceof AddressError,
    );
    assert.throws(
      () =>
        cleanAddress({
          country: "BR",
          postalCode: "123",
          street: "Rua A",
          number: "1",
          neighborhood: "Centro",
          city: "São Paulo",
          region: "SP",
        }),
      /Código postal inválido/,
    );
    assert.doesNotThrow(() =>
      cleanAddress({
        country: "US",
        postalCode: "94105",
        street: "Market St",
        number: "100",
        city: "San Francisco",
        region: "CA",
      }),
    );
    assert.throws(
      () =>
        cleanAddress({
          country: "BR",
          postalCode: "01000-000",
          street: "Rua A",
          number: "1",
          city: "São Paulo",
          region: "SP",
        }),
      /bairro/,
    );
    assert.throws(
      () => cleanAddress({ country: "XX", postalCode: "1", street: "A", number: "1", city: "B", region: "C" }),
      /Selecione o país/,
    );
  });
});
