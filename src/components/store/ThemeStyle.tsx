import { useQuery } from "@tanstack/react-query";
import { activeThemeQuery } from "@/lib/themes.functions";
import { themeCss } from "@/lib/themes";

/** Applies the active storefront theme. Only validated tokens reach the CSS (see themeCss). */
export function ThemeStyle() {
  const { data } = useQuery(activeThemeQuery());
  if (!data) return null;
  return <style>{themeCss(data)}</style>;
}
