import type { RequestHandler } from "express";
import { z } from "zod";
import { findProductImage } from "../orders/order-read.repository.js";
import { AppError } from "../../shared/http/app-error.js";
import {
  isProductImageFilename,
  productImageContentType,
  productImageDirectory,
} from "./product-image.js";

const productParams = z
  .object({ productId: z.string().trim().min(1).max(128) })
  .strict();

export const getProductImageController: RequestHandler = async (
  request,
  response,
  next,
) => {
  const result = productParams.safeParse(request.params);
  if (!result.success) {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid product ID.");
  }
  const product = await findProductImage(result.data.productId);
  if (!product || !isProductImageFilename(product.imageFilename)) {
    throw new AppError(
      404,
      "PRODUCT_IMAGE_NOT_FOUND",
      "Product image was not found.",
    );
  }

  const contentType = await productImageContentType(product.imageFilename);
  if (!contentType) {
    throw new AppError(
      404,
      "PRODUCT_IMAGE_NOT_FOUND",
      "Product image was not found.",
    );
  }
  response.type(contentType);
  response.set("X-Content-Type-Options", "nosniff");
  response.sendFile(
    product.imageFilename,
    { root: productImageDirectory, dotfiles: "deny", maxAge: 3_600_000 },
    (error) => {
      if (!error) return;
      if ("status" in error && error.status === 404) {
        next(
          new AppError(
            404,
            "PRODUCT_IMAGE_NOT_FOUND",
            "Product image was not found.",
          ),
        );
      } else {
        next(error);
      }
    },
  );
};
