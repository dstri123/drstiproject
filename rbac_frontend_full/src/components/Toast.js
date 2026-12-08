import { useEffect, useRef } from "react";
import { CheckCircle2, AlertCircle, Info } from "lucide-react";
import { CloseButton } from "@/components/ui/action-buttons";

export default function Toast({
  message,
  type = "success",
  onClose,
  duration = 3000,
  id
}) {
  // Keep the latest onClose in a ref: ToastProvider passes a new arrow on
  // every render, and restarting the timer each time meant a toast never
  // auto-closed while other toasts kept being added.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (duration) {
      const timer = setTimeout(() => onCloseRef.current?.(), duration);
      return () => clearTimeout(timer);
    }
  }, [duration]);

  const bgColors = {
    success: "bg-green-50 border-green-300",
    error: "bg-red-50 border-red-300",
    info: "bg-blue-50 border-blue-300",
  };

  const textColors = {
    success: "text-green-900",
    error: "text-red-900",
    info: "text-blue-900",
  };

  const iconColors = {
    success: "text-green-600",
    error: "text-red-600",
    info: "text-blue-600",
  };

  const icons = {
    success: <CheckCircle2 className={`w-5 h-5 ${iconColors.success}`} />,
    error: <AlertCircle className={`w-5 h-5 ${iconColors.error}`} />,
    info: <Info className={`w-5 h-5 ${iconColors.info}`} />,
  };

  return (
    <div
      className={`fixed top-20 right-4 max-w-md rounded-lg border p-4 shadow-md transition-all duration-300 animate-in fade-in slide-in-from-right-4 ${bgColors[type]}`}
      role="alert"
    >
      <div className="flex items-start gap-3">
        {icons[type]}
        <div className="flex-1">
          <p className={`text-sm font-medium ${textColors[type]}`}>
            {message}
          </p>
        </div>
        <CloseButton
          showLabel={false}
          size="sm"
          onClick={onClose}
          className="flex-shrink-0"
        />
      </div>
    </div>
  );
}
