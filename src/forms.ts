/**
 * `emir/forms` — forms, inputs, multi-line editing, multi-select, date and
 * color pickers.
 *
 * @packageDocumentation
 */

export {
    Form,
    TextInput,
    NumberInput,
    PasswordInput,
    SelectField,
    CheckboxField,
    BaseFormField,
    type FormField,
    type FormOptions,
    type FormData,
    type ValidationRule,
    type FieldType,
    type SelectOption,
    type SelectFieldOptions,
    type CheckboxFieldOptions
} from './tui/form.js';
export { TextArea, type TextAreaOptions } from './tui/text-area.js';
export { MultiSelect, type MultiSelectOptions, type MultiSelectItem } from './tui/multi-select.js';
export {
    DatePicker,
    type DatePickerOptions,
    type DatePickerConfig
} from './tui/components/forms/date-picker.js';
export {
    ColorPicker,
    type ColorPickerOptions,
    type ColorPickerConfig,
    type ColorValue
} from './tui/components/forms/color-picker.js';
export {
    Autocomplete,
    type AutocompleteOptions,
    type AutocompleteItem
} from './tui/autocomplete.js';
