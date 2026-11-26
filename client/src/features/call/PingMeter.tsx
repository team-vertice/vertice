import "./PingMeter.css";
import { useTranslation } from "react-i18next";
import { useCall } from "@/stores/call";

/**
 * Quality ranges in milliseconds, from best to worst.
 */
const RANGES = [
  { max: 80, name: "good", labelKey: "ping.good" },
  { max: 200, name: "medium", labelKey: "ping.medium" },
  { max: Infinity, name: "bad", labelKey: "ping.bad" },
] as const;

export function PingMeter() {
  const { t } = useTranslation();
  const latency = useCall((state) => state.latency);
  const connection = useCall((state) => state.connection);

  if (latency === null)
    return (
      <span
        className="ping ping--sem-medida"
        title={t("ping.noMeasure")}
        data-testid="ping"
      >
        <i />
        --
      </span>
    );

  const range = RANGES.find((item) => latency <= item.max) ?? RANGES[2];
  const stale = connection !== "connected";

  return (
    <span
      className={`ping ping--${range.name} ${stale ? "is-parada" : ""}`}
      title={t("ping.detail", {
        quality: t(range.labelKey),
        ms: latency,
      })}
      data-testid="ping"
      data-ms={latency}
      data-quality={range.name}
    >
      <i />
      {/*
 * On the same machine the turnaround is faster than a millisecond; "0 ms"
 *           would seem like a broken measurement.
 */}
      {latency < 1 ? "<1 ms" : `${latency} ms`}
    </span>
  );
}
