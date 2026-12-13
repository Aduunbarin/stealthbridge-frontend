import { PRIVATE_ASSETS } from "@/lib/assets";
import type { PrivateAsset } from "@/lib/private-payments";

/** Choose the stablecoin: EURC or USDC. A radio group, so it works with a keyboard and a screen reader. */
export function AssetSelect({ value, onChange, legend = "Currency" }: { value: PrivateAsset; onChange: (a: PrivateAsset) => void; legend?: string }) {
  return (
    <fieldset className="sb-asset-select">
      <legend className="sb-label">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {PRIVATE_ASSETS.map((a) => (
          <label key={a} className="sb-asset-option">
            <input type="radio" name="asset" value={a} checked={value === a} onChange={() => onChange(a)} className="sb-sr-only" />
            <span>{a}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
