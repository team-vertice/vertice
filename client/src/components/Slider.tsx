import "./Slider.css";
interface Props {
  rotulo: string;
  valor: number;
  minimo: number;
  maximo: number;
  passo: number;
  aoMudar: (valor: number) => void;
  formatar?: (valor: number) => string;
  testId?: string;
  desabilitado?: boolean;
}

export function Slider({
  rotulo,
  valor: value,
  minimo,
  maximo,
  passo,
  aoMudar,
  formatar = (v) => `${Math.round(v * 100)}%`,
  testId,
  desabilitado = false,
}: Props) {
  return (
    <label className="slider">
      <span className="slider__rotulo">
        {rotulo}
        <output className="slider__valor">{formatar(value)}</output>
      </span>
      <input
        type="range"
        min={minimo}
        max={maximo}
        step={passo}
        value={value}
        disabled={desabilitado}
        data-testid={testId}
        onChange={(event) => aoMudar(Number(event.target.value))}
      />
    </label>
  );
}
