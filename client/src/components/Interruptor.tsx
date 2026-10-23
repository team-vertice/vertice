import "./Interruptor.css";
interface Props {
  rotulo: string;
  descricao?: string;
  ativo: boolean;
  aoMudar: (ativo: boolean) => void;
  testId?: string;
}

export function Interruptor({ rotulo, descricao, ativo, aoMudar, testId }: Props) {
  return (
    <label className="interruptor">
      <input
        type="checkbox"
        checked={ativo}
        data-testid={testId}
        onChange={(evento) => aoMudar(evento.target.checked)}
      />
      <span className="interruptor__texto">
        {rotulo}
        {descricao && <small>{descricao}</small>}
      </span>
    </label>
  );
}
