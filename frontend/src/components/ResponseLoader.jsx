export default function ResponseLoader({ label = 'Thinking...', skeleton = '' }) {
  return (
    <div className="response-loader" role="status" aria-live="polite">
      {skeleton ? <div className={`media-skeleton is-${skeleton}`} aria-hidden="true" /> : null}
      <div className="response-loader-row">
        <span className="gen-dots" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        <span className="gen-label">{label}</span>
      </div>
    </div>
  );
}
