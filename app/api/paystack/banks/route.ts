import { createClient } from "@/lib/supabase-server";
import { errorMessage, paystackRequest } from "@/lib/paystack";

type PaystackBank = {
  name?: string;
  code?: string;
};

export async function GET() {
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) {
    return Response.json({ error: "Sign in to load Kenyan banks." }, { status: 401 });
  }

  try {
    const banks = await paystackRequest<PaystackBank[]>("/bank?country=kenya");
    return Response.json({
      banks: banks.filter((bank) => bank.name && bank.code)
        .map(({ name, code }) => ({ name, code })),
    });
  } catch (error) {
    return Response.json({ error: errorMessage(error) }, { status: 502 });
  }
}
