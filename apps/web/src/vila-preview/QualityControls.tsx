import { resolutions, normalizeQuality, type Quality } from "./quality";
import {Check} from "lucide-react";
export function QualityControls({
  value,
  onChange,
  receiverCount,
}: {
  value: Quality;
  onChange(value: Quality): void;
  receiverCount?:number;
}) {
  const change = (next: Partial<Quality>) =>
    onChange(normalizeQuality({ ...value, ...next, mode: "custom" }));
  return (
    <div className="o-quality">
      <fieldset className="o-quality-group">
        <legend>Resolução máxima</legend>
        <div className="o-segments">
          {resolutions.map((r) => (
            <button
              type="button"
              key={r.height}
              aria-pressed={value.resolution === r.height}
              onClick={() => change({ resolution: r.height })}
            >
              {r.label}
              {value.resolution===r.height&&<Check size={14} data-quality-check aria-hidden="true"/>}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset className="o-quality-group">
        <legend>Quadros por segundo</legend>
        <div className="o-segments">
          {[15, 30, 60, 120].map((fps) => (
            <button
              type="button"
              key={fps}
              aria-pressed={value.fps === fps}
              onClick={() => change({ fps })}
            >
              {fps} FPS
              {value.fps===fps&&<Check size={14} data-quality-check aria-hidden="true"/>}
            </button>
          ))}
        </div>
      </fieldset>
      <label className="o-field">
        Bitrate máximo por receptor <strong>{value.bitrate} Mbps</strong>
        <div className="o-bitrate">
          <input
            type="range"
            min="1"
            max="50"
            step="1"
            aria-label="Bitrate"
            aria-valuetext={`${value.bitrate} Mbps`}
            value={value.bitrate}
            onChange={(e) => change({ bitrate: Number(e.target.value) })}
          />
        </div>
      </label>
      <p className="v-helper">
        A transmissão ajusta nitidez e fluidez à fonte e à conexão. Até{" "}
        {value.bitrate} Mbps por receptor; 4K e 120 FPS dependem da fonte e do
        computador.
      </p>
      {receiverCount!==undefined && <p className="v-helper">Com {receiverCount} {receiverCount===1?'receptor':'receptores'}, o teto agregado de vídeo é {value.bitrate*receiverCount} Mbps. Áudio e retransmissões somam tráfego; o uso real depende da conexão e de quem está assistindo.</p>}
    </div>
  );
}
