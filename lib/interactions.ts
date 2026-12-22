import { supabase } from "@/lib/supabase";

export async function recordProductInteraction(
  productId: string,
  action: "product_open" | "video_watch" | "like" | "comment" | "favorite" | "share",
) {
  const { data, error: authError } = await supabase.auth.getSession();
  if (authError) throw authError;
  const userId = data.session?.user.id;
  if (!userId) return;
  const { error } = await supabase.from("market_interaction_events").insert({
    user_id: userId,
    product_id: productId,
    action,
  });
  if (error) throw error;
}
