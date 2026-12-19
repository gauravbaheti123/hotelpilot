import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
/** The request-owned QueryClient deduplicates reads; keys never cross users. */
export function profileQueryOptions(userId: string) {
  return queryOptions({
    queryKey: ["profile-display", userId],
    staleTime: 5 * 60_000,
    gcTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("name,photo_url").eq("id", userId).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}
