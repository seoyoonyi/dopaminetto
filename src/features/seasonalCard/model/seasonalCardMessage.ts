export const SEASONAL_CARD_NICKNAME_MAX_LENGTH = 12;
export const SEASONAL_CARD_MESSAGE_MAX_LENGTH = 180;
export const SEASONAL_CARD_MESSAGE_MAX_LINES = 7;

export function validateSeasonalCardMessage(message: string) {
  const normalizedMessage = message.trim();
  const lineCount = normalizedMessage.split(/\r\n?|\n/).length;

  return {
    normalizedMessage,
    isValid:
      normalizedMessage.length > 0 &&
      normalizedMessage.length <= SEASONAL_CARD_MESSAGE_MAX_LENGTH &&
      lineCount <= SEASONAL_CARD_MESSAGE_MAX_LINES,
  };
}
