export default function FacilityCode({ value, className = '' }) {
  const id = String(value ?? '');
  const label = id.length > 18 ? id.slice(0, 9) + '…' + id.slice(-4) : id;
  return (
    <abbr className={'facility-code ' + className} title={id} aria-label={'Warehouse ID ' + id}>
      {label}
    </abbr>
  );
}
