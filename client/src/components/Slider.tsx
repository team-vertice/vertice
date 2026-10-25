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
  valor,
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
        <output className="slider__valor">{formatar(valor)}</output>
      </span>
      <input
        type="range"
        min={minimo}
        max={maximo}
        step={passo}
        value={valor}
        disabled={desabilitado}
        data-testid={testId}
        onChange={(evento) => aoMudar(Number(evento.target.value))}
      />
    </label>
  );
}
