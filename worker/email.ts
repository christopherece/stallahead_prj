export type SendCode = (email: string, code: string) => Promise<void>;

export function resendEmail(apiKey: string, from: string): SendCode {
  return async (email, code) => {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        from,
        to: [email],
        subject: `${code} is your Stall Ahead code`,
        text: `Your Stall Ahead sign-in code is ${code}\n\nIt works for 10 minutes. If you didn't ask for it, you can ignore this email.`,
      }),
    });
    if (!response.ok) throw new Error(`Email provider answered ${response.status}`);
  };
}

/** Development only: shows the code in the terminal instead of emailing it. */
export const printCode: SendCode = async (email, code) => {
  console.log(`\n  Sign-in code for ${email}: ${code}\n`);
};
