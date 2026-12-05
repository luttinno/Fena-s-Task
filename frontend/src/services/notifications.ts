import { toast } from "react-toastify";

export function notifySuccess(message: string): void {
  toast.success(message);
}
