export default function ListingFields({ form, lists, fieldErrors, onChange, idSuffix = '' }) {
  const fieldError = (name) => fieldErrors[name] && <p role="alert">{fieldErrors[name]}</p>

  return (
    <>
      <label htmlFor={'title' + idSuffix}>Title</label>
      <input id={'title' + idSuffix} value={form.title} onChange={(e) => onChange('title', e.target.value)} />
      {fieldError('title')}
      <label htmlFor={'description' + idSuffix}>Description</label>
      <textarea id={'description' + idSuffix} value={form.description} onChange={(e) => onChange('description', e.target.value)} />
      {fieldError('description')}
      <label htmlFor={'category' + idSuffix}>Category</label>
      <select id={'category' + idSuffix} value={form.category} onChange={(e) => onChange('category', e.target.value)}>
        <option value="">Choose…</option>
        {lists.categories.map((name) => <option key={name} value={name}>{name}</option>)}
      </select>
      {fieldError('category')}
      <label htmlFor={'condition' + idSuffix}>Condition</label>
      <select id={'condition' + idSuffix} value={form.condition} onChange={(e) => onChange('condition', e.target.value)}>
        <option value="">Choose…</option>
        {lists.conditions.map((name) => <option key={name} value={name}>{name}</option>)}
      </select>
      {fieldError('condition')}
      <label htmlFor={'price' + idSuffix}>Price ₹</label>
      <input id={'price' + idSuffix} type="number" value={form.price} onChange={(e) => onChange('price', e.target.value)} />
      {fieldError('price')}
    </>
  )
}
