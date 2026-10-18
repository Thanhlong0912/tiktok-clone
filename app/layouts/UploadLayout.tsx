import React from "react";
import TopNav from "./includes/TopNav";

const UploadLayout = ({ children }: { children: React.ReactNode }) => {

  return (
    <>
      <div className="min-h-[100vh] bg-surface-subtle pt-[60px]">
        <TopNav />
        <div className="mx-auto w-full max-w-[1240px] px-4 sm:px-6">
          {children}
        </div>
      </div>
    </>
  );
};

export default UploadLayout;
