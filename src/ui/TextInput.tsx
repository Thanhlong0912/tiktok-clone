import React from 'react'

interface TextInputProps {
  string: string;
  inputType: string;
  placeholder: string;
  onUpdate: (newValue: string) => void;
  error: string;
}

const TextInput = ({ string, inputType, placeholder, error, onUpdate }: TextInputProps) => {
  return (
    <>
      <input
          className="
              block
              w-full
              bg-surface-subtle
              text-ink
              border
              border-line
              rounded-md
              py-2.5
              px-3
              focus:outline-none
          "
          placeholder={placeholder}
          value={string || ''}
          onChange={(event) => onUpdate(event.target.value)}
          type={inputType}
          autoComplete="off"
      />

      <div className="text-red-500 text-[14px] font-semibold">
          {error ? (error) : null}
      </div>
    </>
  )
}

export default TextInput
