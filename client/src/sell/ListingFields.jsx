export default function ListingFields({ form, lists, fieldErrors, onChange, idSuffix = '' }) {
  const fieldError = (name) => fieldErrors[name] && <p role="alert">{fieldErrors[name]}</p>
  const invalid = (name) => (fieldErrors[name] ? true : undefined)

  return (
    <div className="fields">
      <div className="field field-wide">
        <label htmlFor={'title' + idSuffix}>Title</label>
        <input id={'title' + idSuffix} aria-invalid={invalid('title')} value={form.title} onChange={(e) => onChange('title', e.target.value)} />
        {fieldError('title')}
      </div>
      <div className="field field-wide">
        <label htmlFor={'description' + idSuffix}>Description</label>
        <textarea id={'description' + idSuffix} aria-invalid={invalid('description')} value={form.description} onChange={(e) => onChange('description', e.target.value)} />
        {fieldError('description')}
      </div>
      <div className="field">
        <label htmlFor={'category' + idSuffix}>Category</label>
        <select id={'category' + idSuffix} aria-invalid={invalid('category')} value={form.category} onChange={(e) => onChange('category', e.target.value)}>
          <option value="">Choose…</option>
          {lists.categories.map((name) => <option key={name} value={name}>{name}</option>)}
        </select>
        {fieldError('category')}
      </div>
      <div className="field">
        <label htmlFor={'condition' + idSuffix}>Condition</label>
        <select id={'condition' + idSuffix} aria-invalid={invalid('condition')} value={form.condition} onChange={(e) => onChange('condition', e.target.value)}>
          <option value="">Choose…</option>
          {lists.conditions.map((name) => <option key={name} value={name}>{name}</option>)}
        </select>
        {fieldError('condition')}
      </div>
      <div className="field">
        <label htmlFor={'price' + idSuffix}>Price ₹</label>
        <input id={'price' + idSuffix} type="number" aria-invalid={invalid('price')} value={form.price} onChange={(e) => onChange('price', e.target.value)} />
        {fieldError('price')}
      </div>
    </div>
  )
}
