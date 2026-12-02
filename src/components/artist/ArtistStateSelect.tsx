import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { INDIAN_STATES_AND_UTS } from "@/lib/indiaStates";

export function ArtistStateSelect({
  value,
  onChange,
  disabled = false,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  return (
    <Select value={value || undefined} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger aria-label="State or union territory">
        <SelectValue placeholder="Choose your state or union territory" />
      </SelectTrigger>
      <SelectContent>
        {INDIAN_STATES_AND_UTS.map((state) => (
          <SelectItem key={state} value={state}>{state}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}