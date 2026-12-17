import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@repo/ui/components/select';
import type { FieldProps } from './base-field';
import { BaseField } from './base-field';

// type MultipleSelectFieldProps<TValue, TMultiple> = {
//   multiple: true;
//   defaultValue?: Array<TValue>;
// } & (boolean extends TMultiple ? never : unknown);

// type SingleSelectFieldProps<TValue, TMultiple> = {
//   defaultValue?: TValue;
//   multiple?: false;
// } & (boolean extends TMultiple
//   ? never
//   : [TMultiple] extends [true]
//     ? never
//     : unknown);

// type SelectFieldProps<TValue, TMultiple extends boolean | undefined = false> = {
//   placeholder: string;
//   autofocus?: boolean;
//   // defaultValue?: TMultiple extends true ? Array<TValue> : TValue;
//   // multiple?: TMultiple;
//   items: Array<{ label: string; value: TValue }>;
// } & (
//   | SingleSelectFieldProps<TValue, TMultiple>
//   | MultipleSelectFieldProps<TValue, TMultiple>
// ) &
//   FieldProps<TValue>;

type SelectFieldValue<
  TValue,
  TMultiple extends boolean | undefined,
> = TMultiple extends true ? TValue[] : TValue;

type SelectFieldProps<
  TValue,
  TMultiple extends boolean | undefined = false,
> = FieldProps<NoInfer<SelectFieldValue<TValue, TMultiple>>> & {
  placeholder: string;
  autofocus?: boolean;
  items: Array<{ label: string; value: TValue }>;
  mapValue?: (
    value: SelectFieldValue<TValue, TMultiple>,
  ) => SelectFieldValue<TValue, TMultiple> | null;
  multiple?: TMultiple;
} & ([TMultiple] extends [false | undefined]
    ? unknown
    : { multiple: TMultiple });

export function SelectField<
  TValue,
  TMultiple extends boolean | undefined = false,
>({
  placeholder,
  field,
  required,
  autofocus,
  // defaultValue,
  mapValue,
  items,
  multiple,
  ...props
}: SelectFieldProps<TValue, TMultiple>) {
  type Value = SelectFieldValue<TValue, TMultiple>;
  return (
    <BaseField
      field={field}
      {...props}
      required
      children={({ field, isInvalid, isSubmitting }) => (
        <Select<TValue, boolean>
          multiple={multiple}
          items={items}
          disabled={isSubmitting}
          value={mapValue ? mapValue(field.state.value) : field.state.value}
          required={required}
          onValueChange={(v) => {
            if (v === null) return;
            field.handleChange(v as Value);
          }}
        >
          <>
            <SelectTrigger className="w-[180px]" aria-invalid={isInvalid}>
              <SelectValue placeholder={placeholder} autoFocus={autofocus} />
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              <SelectGroup>
                {items.map((item) => (
                  <SelectItem key={item.label} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </>
        </Select>
      )}
    />
  );
}
