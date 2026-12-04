-- CreateTable
CREATE TABLE "OrderEmail" (
    "id" TEXT NOT NULL,
    "cafeId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "to" TEXT[],
    "cc" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "OrderEmail_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderEmailItem" (
    "orderEmailId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "supplierUnit" TEXT,
    "unitsPer" DECIMAL(10,2),

    CONSTRAINT "OrderEmailItem_pkey" PRIMARY KEY ("orderEmailId","itemId")
);

-- CreateIndex
CREATE INDEX "OrderEmail_cafeId_idx" ON "OrderEmail"("cafeId");

-- CreateIndex
CREATE INDEX "OrderEmailItem_itemId_idx" ON "OrderEmailItem"("itemId");

-- AddForeignKey
ALTER TABLE "OrderEmail" ADD CONSTRAINT "OrderEmail_cafeId_fkey" FOREIGN KEY ("cafeId") REFERENCES "Cafe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderEmailItem" ADD CONSTRAINT "OrderEmailItem_orderEmailId_fkey" FOREIGN KEY ("orderEmailId") REFERENCES "OrderEmail"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderEmailItem" ADD CONSTRAINT "OrderEmailItem_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Hand-written: supplier unit and conversion are set together, conversion > 0.
ALTER TABLE "OrderEmailItem" ADD CONSTRAINT "OrderEmailItem_supplier_unit_check"
  CHECK (("supplierUnit" IS NULL AND "unitsPer" IS NULL) OR ("supplierUnit" IS NOT NULL AND "unitsPer" > 0));
