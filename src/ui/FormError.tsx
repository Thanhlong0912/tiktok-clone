/** An error about the whole form. One about a field goes under that field. */
const FormError = ({ message }: { message: string }) =>
  message ? (
    <p role="alert" className="pt-4 text-[14px] font-semibold text-accent-ink">
      {message}
    </p>
  ) : null

export default FormError
