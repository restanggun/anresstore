import { SearchField, SearchSubmit } from "@anres/ui";
import { useId } from "react";

type AdminSearchBarProps = {
  label: string;
  placeholder: string;
  value: string;
  appliedValue: string;
  onChange: (value: string) => void;
  onSearch: (value: string) => void;
};

export function AdminSearchBar({ label, placeholder, value, appliedValue, onChange, onSearch }: AdminSearchBarProps) {
  const id = useId();

  return (
    <form className="order-toolbar transaction-search-toolbar" role="search" onSubmit={event => {
      event.preventDefault();
      onSearch(value.trim());
    }}>
      <label className="sr-only" htmlFor={id}>{label}</label>
      <SearchField id={id} placeholder={placeholder} maxLength={200} value={value}
        onChange={event => onChange(event.target.value)}>
        <SearchSubmit label={label}/>
      </SearchField>
      {appliedValue && (
        <button type="button" className="outline-button" onClick={() => {
          onChange("");
          onSearch("");
        }}>Hapus pencarian</button>
      )}
    </form>
  );
}
