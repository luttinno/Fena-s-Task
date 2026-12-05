export interface ConfirmationEmail {
  to: string;
  subject: string;
  body: string;
}

export interface EmailSender {
  send(
    email: ConfirmationEmail,
    idempotencyKey: string,
  ): Promise<{ deliveryPreview: string }>;
}

function formatMinorAmount(amountMinor: number, currency: string): string {
  const wholeUnits = Math.floor(amountMinor / 100);
  const minorUnits = String(amountMinor % 100).padStart(2, "0");
  return `${currency} ${wholeUnits}.${minorUnits}`;
}

export function createConfirmationEmail(input: {
  orderId: string;
  recipientEmail: string;
  customerName: string;
  totalMinor: number;
  currency: string;
  items: Array<{ productName: string; quantity: number }>;
}): ConfirmationEmail {
  return {
    to: input.recipientEmail,
    subject: `Order ${input.orderId} confirmation`,
    body: [
      `Hello ${input.customerName},`,
      "",
      `Your order ${input.orderId} has been paid successfully.`,
      "Items:",
      ...input.items.map((item) => `- ${item.productName} x ${item.quantity}`),
      `Total: ${formatMinorAmount(input.totalMinor, input.currency)}`,
    ].join("\n"),
  };
}

export const simulatedEmailSender: EmailSender = {
  async send(email) {
    return {
      deliveryPreview: `SIMULATED EMAIL\nTo: ${email.to}\nSubject: ${email.subject}\n\n${email.body}`,
    };
  },
};
