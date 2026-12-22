// eslint-disable-next-line @typescript-eslint/no-namespace
export namespace Models {
  /**
   * A record from the API. The backend keeps the document shape the pages were
   * written against: `$id`, `$createdAt` and nested relations (`user`, `likes`, ...).
   */
  export type Document = {
    $id: string;
    $createdAt: string;
    $updatedAt: string;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    [key: string]: any;
  };

  export type DocumentList = {
    total: number;
    documents: Document[];
  };
}

export type INavLink = {
  imgURL: JSX.Element;
  route: string;
  label: string;
};

export type IUpdateUser = {
  userId: string;
  name: string;
  bio: string;
  file: File[];
};

export type INewPost = {
  caption: string;
  file: File[];
  location?: string;
  tags?: string;
};

export type IUpdatePost = {
  postId: string;
  caption: string;
  file: File[];
  location?: string;
  tags?: string;
};

export type IUser = {
  id: string;
  name: string;
  username: string;
  email: string;
  imageUrl: string;
  bio: string;
};

export type INewUser = {
  name: string;
  email: string;
  username: string;
  password: string;
};
