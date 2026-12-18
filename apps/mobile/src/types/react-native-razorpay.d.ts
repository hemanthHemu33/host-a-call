declare module 'react-native-razorpay' {
  export type RazorpayCheckoutSuccess = {
    razorpay_order_id?: string;
    razorpay_payment_id: string;
    razorpay_signature?: string;
  };

  const RazorpayCheckout: {
    open(options: Record<string, unknown>): Promise<RazorpayCheckoutSuccess>;
  };

  export default RazorpayCheckout;
}
